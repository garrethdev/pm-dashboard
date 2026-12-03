import { createClient } from "@supabase/supabase-js";

/**
 * MCP phase 3 (2026-12-03): signing in from the Claude apps (web, desktop,
 * phone), which cannot be handed a personal token the way Claude Code is.
 *
 * Supabase Auth is the sign-in server (Authentication → OAuth Server, client
 * "Claude", dynamic registration off). The flow:
 *
 *   1. Claude calls /api/mcp with no token and gets a 401 that points at
 *      /.well-known/oauth-protected-resource/api/mcp.
 *   2. That document names Supabase (`<SUPABASE_URL>/auth/v1`) as the sign-in
 *      server; Claude reads Supabase's own discovery document from there.
 *   3. Supabase sends the person to /oauth/consent on the dashboard, behind the
 *      usual sign-in. They press Allow; Supabase hands Claude a login pass.
 *   4. Claude sends that pass to /api/mcp. `authenticateMcp` accepts it only
 *      if Supabase confirms it, it was issued to MCP_OAUTH_CLIENT_ID, and the
 *      email is in ALLOWED_EMAILS.
 *
 * The pass is an ordinary Supabase login (role `authenticated`), so it could
 * also be sent to the database directly. Since migration
 * 20261203095310_authenticated_no_data that role reaches no data, which is why
 * this phase waited for it.
 */

/** Where the protected-resource document for /api/mcp lives (RFC 9728, path form). */
export function resourceMetadataUrl(origin: string): string {
  return `${origin}/.well-known/oauth-protected-resource/api/mcp`;
}

/** The protected-resource document. Null when phase 3 is not switched on. */
export function protectedResourceMetadata(
  origin: string,
  env: Record<string, string | undefined> = process.env,
): Record<string, unknown> | null {
  const supabaseUrl = env.SUPABASE_URL?.replace(/\/+$/, "");
  if (!env.MCP_OAUTH_CLIENT_ID?.trim() || !supabaseUrl) return null;
  return {
    resource: `${origin}/api/mcp`,
    authorization_servers: [`${supabaseUrl}/auth/v1`],
    bearer_methods_supported: ["header"],
    resource_name: "PM Dashboard",
  };
}

/** A login pass is a JWT: three base64url parts. Personal tokens never are. */
export function looksLikeJwt(token: string): boolean {
  return /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]*$/.test(token);
}

/**
 * The claims of a JWT, NOT checked. Only for a cheap first look; a pass is
 * trusted only after Supabase has confirmed it (`supabaseEmailForPass`).
 */
export function unverifiedClaims(token: string): Record<string, unknown> | null {
  try {
    const part = token.split(".")[1];
    const json = Buffer.from(part, "base64url").toString("utf8");
    const claims = JSON.parse(json) as unknown;
    return claims && typeof claims === "object" ? (claims as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/**
 * Asks Supabase whether the pass is genuine, unexpired and its sign-in not
 * ended, and returns the person's email. Null for anything else. This is a
 * call to Supabase Auth, not to the database.
 */
export async function supabaseEmailForPass(token: string): Promise<string | null> {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_ANON_KEY;
  if (!url || !key) return null;
  const supabase = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const { data, error } = await supabase.auth.getUser(token);
  if (error || !data.user?.email) return null;
  return data.user.email;
}
