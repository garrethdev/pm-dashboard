import { NextResponse } from "next/server";
import { protectedResourceMetadata } from "@/server/mcp/oauth";

/**
 * GET /.well-known/oauth-protected-resource[/api/mcp] — tells the Claude apps
 * that /api/mcp signs people in through Supabase Auth (MCP phase 3,
 * 2026-12-03; RFC 9728). Served at both the plain and the path form, since
 * clients look for either. 404 while MCP_OAUTH_CLIENT_ID is unset, so the
 * sign-in does not exist until it is switched on.
 *
 * Public, like the MCP route itself: proxy.ts lets this prefix through.
 */
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const doc = protectedResourceMetadata(new URL(request.url).origin);
  if (!doc) return NextResponse.json({ error: "Not available." }, { status: 404 });
  return NextResponse.json(doc, { headers: { "Cache-Control": "public, max-age=300" } });
}
