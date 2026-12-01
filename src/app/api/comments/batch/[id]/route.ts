import { NextResponse } from "next/server";
import { requireSession } from "@/lib/api-auth";
import { getBatchSets, isUuid } from "@/lib/data/comments";

/** GET /api/comments/batch/:id — the sets of one press of Generate, read again while they are written. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const denied = await requireSession();
  if (denied) return denied;
  const { id } = await params;
  if (!isUuid(id)) return NextResponse.json({ error: "No such batch." }, { status: 404 });
  try {
    return NextResponse.json({ sets: await getBatchSets(id) });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : "The batch could not be read" }, { status: 502 });
  }
}
