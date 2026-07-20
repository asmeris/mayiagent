import { NextResponse } from "next/server";
import { collectionHistory } from "@/lib/history/sqlite";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface RouteContext {
  params: Promise<{ id: string }>;
}

function validId(id: string): boolean {
  return /^[a-f0-9]{64}$/.test(id);
}

export async function GET(_request: Request, { params }: RouteContext) {
  const { id } = await params;
  if (!validId(id)) return NextResponse.json({ error: "Invalid collection ID." }, { status: 400 });
  try {
    const history = collectionHistory();
    const detail = history.find(id);
    if (!detail) return NextResponse.json({ error: "Saved collection not found." }, { status: 404 });
    history.touch(id);
    return NextResponse.json(detail, { headers: { "cache-control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Local collection history is unavailable." }, { status: 503 });
  }
}

export async function DELETE(_request: Request, { params }: RouteContext) {
  const { id } = await params;
  if (!validId(id)) return NextResponse.json({ error: "Invalid collection ID." }, { status: 400 });
  try {
    const removed = collectionHistory().delete(id);
    return removed
      ? new NextResponse(null, { status: 204 })
      : NextResponse.json({ error: "Saved collection not found." }, { status: 404 });
  } catch {
    return NextResponse.json({ error: "Local collection history is unavailable." }, { status: 503 });
  }
}
