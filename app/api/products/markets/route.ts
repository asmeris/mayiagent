import { NextResponse } from "next/server";
import { z } from "zod";
import { collectionHistory, productMarketFingerprint } from "@/lib/history/sqlite";
import { isSafeProductUrl } from "@/lib/import/csv";
import { findProductMarkets } from "@/lib/products/markets";
import type { ProductMarketLookupInput } from "@/lib/products/market-types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 180;

const MarketRequest = z.object({
  productId: z.string().min(1).max(120),
  name: z.string().min(1).max(200),
  category: z.string().max(120).optional(),
  productUrl: z.string().max(2_048).refine(isSafeProductUrl, "productUrl must be a safe HTTP(S) link").optional(),
  country: z.string().trim().min(2).max(80),
});

export async function POST(request: Request) {
  try {
    const input = MarketRequest.parse(await request.json()) as ProductMarketLookupInput;
    let cacheWarning: string | undefined;
    try {
      const history = collectionHistory();
      const cached = history.findProductMarket(input);
      if (cached) {
        history.touchProductMarket(input);
        return NextResponse.json({
          result: cached,
          cached: true,
          cacheKey: productMarketFingerprint(input),
        });
      }
    } catch {
      cacheWarning = "Local country-search cache is unavailable.";
    }

    const response = await findProductMarkets(input);
    let cacheKey: string | undefined;
    if (response.result.status === "found") {
      try {
        cacheKey = collectionHistory().saveProductMarket(input, response.result);
      } catch {
        cacheWarning = "The country result could not be saved to local SQLite.";
      }
    }
    return NextResponse.json({
      ...response,
      cacheKey,
      warning: [response.warning, cacheWarning].filter(Boolean).join(" ") || undefined,
    });
  } catch (error) {
    const message = error instanceof z.ZodError
      ? error.issues[0]?.message ?? "The country lookup is invalid."
      : error instanceof Error
        ? error.message
        : "The country seller search could not finish.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
