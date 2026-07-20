import { NextResponse } from "next/server";
import { collectionHistory } from "@/lib/history/sqlite";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    return NextResponse.json(
      { collections: collectionHistory().list() },
      { headers: { "cache-control": "no-store" } },
    );
  } catch {
    return NextResponse.json({ error: "Local collection history is unavailable." }, { status: 503 });
  }
}
