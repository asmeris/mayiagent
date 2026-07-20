import { NextResponse } from "next/server";
import { z } from "zod";
import { generateCollectionDirection } from "@/lib/director/analyze";
import { collectionHistory, directionForImport } from "@/lib/history/sqlite";
import { isSafeProductUrl, type EvidenceImportSummary } from "@/lib/import/csv";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 180;

const DirectorRequest = z.object({
  summary: z.object({
    version: z.literal(1),
    importedAt: z.string().min(1),
    dateRange: z.object({ start: z.string(), end: z.string() }),
    currencies: z.array(z.string()).max(20),
    products: z.array(z.object({
      productId: z.string().min(1).max(120),
      productUrl: z.string().max(2_048).refine(isSafeProductUrl, "productUrl must be a safe HTTP(S) link").optional(),
      name: z.string().min(1).max(200),
      category: z.string().max(120).optional(),
      currency: z.string().max(3),
      metrics: z.object({
        impressions: z.number().nonnegative(),
        views: z.number().nonnegative(),
        clicks: z.number().nonnegative(),
        addToCarts: z.number().nonnegative(),
        orders: z.number().nonnegative(),
        unitsSold: z.number().nonnegative(),
        grossSales: z.number().nonnegative(),
      }),
      periods: z.array(z.object({
        date: z.string(),
        metrics: z.object({
          impressions: z.number().nonnegative(),
          views: z.number().nonnegative(),
          clicks: z.number().nonnegative(),
          addToCarts: z.number().nonnegative(),
          orders: z.number().nonnegative(),
          unitsSold: z.number().nonnegative(),
          grossSales: z.number().nonnegative(),
        }),
      })).max(400).optional(),
    }).passthrough()).min(1).max(500),
  }).passthrough(),
});

export async function POST(request: Request) {
  try {
    const body = DirectorRequest.parse(await request.json());
    const summary = body.summary as unknown as EvidenceImportSummary;
    let historyWarning: string | undefined;

    try {
      const history = collectionHistory();
      const cached = history.findReusable(summary);
      if (cached) {
        const direction = directionForImport(cached.direction, summary.importedAt);
        const cacheKey = history.save(summary, { direction, warning: cached.warning });
        history.touch(cacheKey);
        return NextResponse.json({ direction, warning: cached.warning, cached: true, cacheKey });
      }
    } catch {
      historyWarning = "Local SQLite history is unavailable; this direction was not loaded from cache.";
    }

    const result = await generateCollectionDirection(summary);
    let cacheKey: string | undefined;
    try {
      cacheKey = collectionHistory().save(summary, result);
    } catch {
      historyWarning = "Local SQLite history is unavailable; this direction could not be saved.";
    }
    return NextResponse.json({ ...result, cached: false, cacheKey, historyWarning });
  } catch (error) {
    const message = error instanceof z.ZodError
      ? error.issues[0]?.message ?? "The product summary is invalid."
      : error instanceof Error
        ? error.message
        : "The collection director could not finish.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
