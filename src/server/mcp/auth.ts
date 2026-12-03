import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { isEmailAllowed, isReviewer } from "@/lib/auth";
import { underLimit } from "@/server/mcp/gate";
import { looksLikeJwt, supabaseEmailForPass, unverifiedClaims } from "@/server/mcp/oauth";

/**
 * The door of the read-only MCP server (/api/mcp, Garreth 2026-11-26).
 *
 * Phase 1 is one person in Claude Code, so the door is a personal token sent as
 * `Authorization: Bearer <token>`. Vercel never holds the token itself, only
 * its SHA-256, in MCP_TOKENS:
 *
 *   MCP_TOKENS=garreth@example.com=3f1c…e9,someone@example.com=a0b2…44
 *
 * `scripts/mcp-token.mjs` makes a token and prints the line to add.
 *
 * Three rules, the same as the warmup robot's door (api-token.ts):
 * - An empty MCP_TOKENS shuts the door (503). A missing setting never opens it.
 * - The email on the token must ALSO be in ALLOWED_EMAILS. The token list can
 *   narrow who gets in, never widen it, so removing someone from
 *   ALLOWED_EMAILS removes their MCP access too.
 * - AUTH_BYPASS is ignored here, in development as well. Claude talks to the
 *   live database through this door, so it always asks for the token.
 *
 * Phase 3 (2026-12-03) adds the second door, for the Claude apps: a Supabase
 * login pass from the OAuth sign-in (src/server/mcp/oauth.ts). It opens only
 * when MCP_OAUTH_CLIENT_ID is set, only for a pass Supabase confirms and that
 * was issued to that client, and only for an email in ALLOWED_EMAILS. Either
 * list being set keeps the door up; with neither it answers 503.
 */

export interface McpCaller {
  email: string;
  /** May read recorded posting sessions (REVIEWER_EMAILS), as on the Sessions page. */
  reviewer: boolean;
  via: "token" | "oauth";
}

export type McpAuth =
  | { ok: true; caller: McpCaller }
  | { ok: false; status: 401 | 503; error: string; code: string };

interface TokenEntry {
  email: string;
  hash: Buffer;
}

/** Parse MCP_TOKENS. Entries that are not `email=<64 hex>` are skipped, not trusted. */
export function parseTokenList(raw: string | undefined): TokenEntry[] {
  return (raw ?? "")
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean)
    .flatMap((part) => {
      const at = part.lastIndexOf("=");
      if (at <= 0) return [];
      const email = part.slice(0, at).trim().toLowerCase();
      const hex = part.slice(at + 1).trim().toLowerCase();
      if (!email.includes("@") || !/^[0-9a-f]{64}$/.test(hex)) return [];
      return [{ email, hash: Buffer.from(hex, "hex") }];
    });
}

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/**
 * The key that signs a person's export links (phase 2): their own entry in
 * MCP_TOKENS. Someone who only signs in from the Claude apps (phase 3) has no
 * entry, so theirs is derived from the service key and their email instead.
 * A link stops working when their email leaves ALLOWED_EMAILS, or when the
 * door they came through is shut. Null when there is no key for them.
 */
export function exportKeyFor(email: string, env: Record<string, string | undefined> = process.env): Buffer | null {
  const want = email.trim().toLowerCase();
  if (!isEmailAllowed(want)) return null;
  const entry = parseTokenList(env.MCP_TOKENS).find((e) => e.email === want);
  if (entry) return entry.hash;
  if (env.MCP_OAUTH_CLIENT_ID?.trim() && env.SUPABASE_SERVICE_ROLE_KEY) {
    return createHmac("sha256", env.SUPABASE_SERVICE_ROLE_KEY).update(`mcp-export-oauth:${want}`).digest();
  }
  return null;
}

/** Looks up the email behind a Supabase login pass; replaced in tests. */
export type PassCheck = (token: string) => Promise<string | null>;

export async function authenticateMcp(
  authorization: string | null,
  env: Record<string, string | undefined> = process.env,
  checkPass: PassCheck = supabaseEmailForPass,
): Promise<McpAuth> {
  const entries = parseTokenList(env.MCP_TOKENS);
  const oauthClient = env.MCP_OAUTH_CLIENT_ID?.trim() ?? "";
  if (entries.length === 0 && !oauthClient) {
    return {
      ok: false,
      status: 503,
      error: "The PM Dashboard MCP is not set up: MCP_TOKENS and MCP_OAUTH_CLIENT_ID are both empty.",
      code: "not_configured",
    };
  }

  const header = authorization ?? "";
  const given = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  if (!given) {
    return { ok: false, status: 401, error: "Missing token.", code: "unauthorized" };
  }

  if (looksLikeJwt(given)) return passDoor(given, oauthClient, checkPass);

  // Compare every entry, in constant time, and only decide afterwards, so how
  // long a refusal takes says nothing about which entry came close.
  const givenHash = createHash("sha256").update(given).digest();
  let match: TokenEntry | null = null;
  for (const entry of entries) {
    if (timingSafeEqual(givenHash, entry.hash) && !match) match = entry;
  }
  if (!match || !isEmailAllowed(match.email)) {
    return { ok: false, status: 401, error: "Wrong or missing token.", code: "unauthorized" };
  }
  return { ok: true, caller: { email: match.email, reviewer: isReviewer(match.email), via: "token" } };
}

/**
 * Passes Supabase has confirmed, by their SHA-256, kept for up to a minute (never
 * past the pass's own expiry). Claude sends the same pass on every call, so this
 * keeps it to one call to Supabase a minute per person.
 */
const confirmed = new Map<string, { email: string; until: number }>();
const CONFIRMED_MS = 60_000;
/** The claims below can be forged by anyone; this caps how often that costs a call to Supabase. */
const PASS_CHECK_KEY = "#pass-check";

/** Test hook: forget every confirmed pass. */
export function resetPassCache(): void {
  confirmed.clear();
}

/**
 * The phase 3 door. The cheap checks come first, on the unchecked claims, so
 * a pass from another app or a dashboard browser session never costs a call
 * to Supabase. Since anyone can write those claims, the calls to Supabase that
 * remain are capped per server instance (60 a minute, shared), and a confirmed
 * pass is remembered for a minute.
 */
async function passDoor(given: string, oauthClient: string, checkPass: PassCheck, now = Date.now()): Promise<McpAuth> {
  const refused: McpAuth = { ok: false, status: 401, error: "Sign-in not accepted.", code: "unauthorized" };
  if (!oauthClient) return refused;
  const claims = unverifiedClaims(given);
  if (!claims || claims.client_id !== oauthClient || claims.role !== "authenticated") return refused;
  const exp = typeof claims.exp === "number" ? claims.exp * 1000 : now + CONFIRMED_MS;
  if (exp <= now) return refused;

  const key = createHash("sha256").update(given).digest("hex");
  const known = confirmed.get(key);
  let email = known && known.until > now ? known.email : null;
  if (!email) {
    if (!underLimit(PASS_CHECK_KEY, now)) {
      return { ok: false, status: 401, error: "Too many sign-in checks. Try again in a minute.", code: "unauthorized" };
    }
    email = (await checkPass(given))?.trim().toLowerCase() ?? null;
    if (email) confirmed.set(key, { email, until: Math.min(now + CONFIRMED_MS, exp) });
  }
  if (!email || !isEmailAllowed(email)) return refused;
  return { ok: true, caller: { email, reviewer: isReviewer(email), via: "oauth" } };
}
