import { NextResponse } from "next/server";
import { fetchProductMedia } from "@/lib/products/media";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

export async function GET(request: Request) {
  const productUrl = new URL(request.url).searchParams.get("productUrl")?.trim() ?? "";
  if (!productUrl) return NextResponse.json({ error: "A productUrl is required." }, { status: 400 });
  try {
    const media = await fetchProductMedia(productUrl);
    return new Response(new Uint8Array(media.bytes), {
      headers: {
        "cache-control": "private, max-age=21600",
        "content-type": media.contentType,
        "x-content-type-options": "nosniff",
        "x-mayiagent-media-source": new URL(media.sourcePage).hostname,
      },
    });
  } catch {
    // Missing optional preview media is a normal fallback condition, not a
    // broken page resource. A quiet 204 keeps the procedural model visible.
    return new Response(null, { status: 204, headers: { "cache-control": "private, max-age=3600" } });
  }
}
