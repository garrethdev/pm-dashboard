import { NextResponse } from "next/server";
import { requireSession } from "@/lib/api-auth";
import { getFleetDeep } from "@/lib/data/fleet-deep-build";
import { getFleet } from "@/lib/fleet-server";

/** GET /api/analytics/deep — the main Analytics page's Deep side (DA-10), every platform pill at once; asked for the first time Deep is pressed. */
export async function GET() {
  const denied = await requireSession();
  if (denied) return denied;
  try {
    const { data, fetchedAt } = await getFleetDeep(await getFleet());
    return NextResponse.json({ data, fetchedAt });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : "unknown error" }, { status: 502 });
  }
}
