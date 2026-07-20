import { NextResponse } from "next/server";
import { z } from "zod";
import { collectionHistory, productLookupFingerprint } from "@/lib/history/sqlite";
import { isSafePublicProductUrl, resolveLiveProductPage } from "@/lib/products/resolve";
import type { ProductLookupInput } from "@/lib/products/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 180;

const LookupRequest = z.object({
  productId: z.string().min(1).max(120),
  name: z.string().min(1).max(200),
  category: z.string().max(120).optional(),
  platforms: z.array(z.string().max(100)).max(20).default([]),
  sources: z.array(z.string().max(100)).max(20).default([]),
});

export async function POST(request: Request) {
  try {
    const input = LookupRequest.parse(await request.json()) as ProductLookupInput;
    let historyWarning: string | undefined;

    try {
      const history = collectionHistory();
      const cached = history.findProductLink(input);
      if (cached?.url && isSafePublicProductUrl(cached.url)) {
        history.touchProductLink(input);
        return NextResponse.json({
          resolution: cached,
          cached: true,
          cacheKey: productLookupFingerprint(input),
        });
      }
    } catch {
      historyWarning = "Local product-link cache is unavailable.";
    }

    const result = await resolveLiveProductPage(input);
    let cacheKey: string | undefined;
    if (result.resolution.status === "found") {
      try {
        cacheKey = collectionHistory().saveProductLink(input, result.resolution);
      } catch {
        historyWarning = "The live result could not be saved to local SQLite.";
      }
    }
    return NextResponse.json({
      ...result,
      cacheKey,
      warning: [result.warning, historyWarning].filter(Boolean).join(" ") || undefined,
    });
  } catch (error) {
    const message = error instanceof z.ZodError
      ? error.issues[0]?.message ?? "The product lookup is invalid."
      : error instanceof Error
        ? error.message
        : "The live product search could not finish.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
