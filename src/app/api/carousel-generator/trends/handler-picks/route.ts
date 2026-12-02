import { bad, guard, ok } from "@/server/carousel/http";
import { logError } from "@/server/carousel/log";
import { handlerPicks } from "@/server/trends/repo";

/** The Handler picks section (2026-12-02): every pick, best fit first; `?offset=` pages on. */
export async function GET(req: Request) {
  const g = await guard();
  if (g.denied) return g.denied;
  const offset = Number(new URL(req.url).searchParams.get("offset"));
  try {
    return ok(await handlerPicks(g.email, Number.isInteger(offset) && offset > 0 ? offset : 0));
  } catch (err) {
    logError("handler picks", err);
    return bad("Handler picks could not be loaded", 502);
  }
}

export const dynamic = "force-dynamic";
