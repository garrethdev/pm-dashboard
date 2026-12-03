import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { authenticateMcp, exportKeyFor, hashToken, parseTokenList, resetPassCache } from "@/server/mcp/auth";
import { CALLS_PER_MINUTE, resetGate, underLimit } from "@/server/mcp/gate";

const TOKEN = "a-long-random-test-token-0123456789";
const env = (tokens: string) => ({ MCP_TOKENS: tokens });
const CLIENT = "34ce4804-f411-4f12-a696-e8c682b1df24";
const oauthEnv = { MCP_TOKENS: "", MCP_OAUTH_CLIENT_ID: CLIENT };
/** An unsigned JWT-shaped pass; the signature is Supabase's job, stubbed here. */
const pass = (claims: Record<string, unknown>) =>
  ["e30", Buffer.from(JSON.stringify({ role: "authenticated", ...claims })).toString("base64url"), "sig"].join(".");

describe("MCP door", () => {
  beforeEach(() => {
    vi.stubEnv("ALLOWED_EMAILS", "garreth@example.com,czed@example.com");
    vi.stubEnv("REVIEWER_EMAILS", "garreth@example.com");
    resetPassCache();
    resetGate();
  });
  afterEach(() => vi.unstubAllEnvs());

  it("signs export links with the person's own token hash, and only while they are allowed", async () => {
    const tokens = env(`garreth@example.com=${hashToken(TOKEN)}`);
    expect(exportKeyFor("Garreth@example.com", tokens)?.toString("hex")).toBe(hashToken(TOKEN));
    expect(exportKeyFor("czed@example.com", tokens)).toBeNull();
    vi.stubEnv("ALLOWED_EMAILS", "czed@example.com");
    expect(exportKeyFor("garreth@example.com", tokens)).toBeNull();
  });

  it("stays shut when no token is configured", async () => {
    const r = await authenticateMcp(`Bearer ${TOKEN}`, env(""));
    expect(r).toMatchObject({ ok: false, status: 503 });
  });

  it("lets in the right token for an allowed email", async () => {
    const r = await authenticateMcp(`Bearer ${TOKEN}`, env(`garreth@example.com=${hashToken(TOKEN)}`));
    expect(r).toEqual({ ok: true, caller: { email: "garreth@example.com", reviewer: true, via: "token" } });
  });

  it("refuses a wrong or missing token", async () => {
    const tokens = env(`garreth@example.com=${hashToken(TOKEN)}`);
    expect(await authenticateMcp("Bearer nope", tokens)).toMatchObject({ ok: false, status: 401 });
    expect(await authenticateMcp(null, tokens)).toMatchObject({ ok: false, status: 401 });
    expect(await authenticateMcp(TOKEN, tokens)).toMatchObject({ ok: false, status: 401 });
  });

  it("refuses a valid token whose email is not on ALLOWED_EMAILS", async () => {
    const r = await authenticateMcp(`Bearer ${TOKEN}`, env(`stranger@example.com=${hashToken(TOKEN)}`));
    expect(r).toMatchObject({ ok: false, status: 401 });
  });

  it("marks non-reviewers so the sessions tool stays hidden", async () => {
    const r = await authenticateMcp(`Bearer ${TOKEN}`, env(`czed@example.com=${hashToken(TOKEN)}`));
    expect(r).toMatchObject({ ok: true, caller: { email: "czed@example.com", reviewer: false } });
  });

  it("ignores AUTH_BYPASS", async () => {
    vi.stubEnv("AUTH_BYPASS", "true");
    expect(await authenticateMcp(null, env(`garreth@example.com=${hashToken(TOKEN)}`))).toMatchObject({ ok: false, status: 401 });
  });

  it("shuts only when neither door is configured", async () => {
    const r = await authenticateMcp(`Bearer ${TOKEN}`, { MCP_TOKENS: "", MCP_OAUTH_CLIENT_ID: CLIENT });
    expect(r).toMatchObject({ ok: false, status: 401 });
  });

  it("lets in a Claude-app pass for an allowed email, once Supabase confirms it", async () => {
    const check = vi.fn(async () => "Czed@example.com");
    const r = await authenticateMcp(`Bearer ${pass({ client_id: CLIENT })}`, oauthEnv, check);
    expect(r).toEqual({ ok: true, caller: { email: "czed@example.com", reviewer: false, via: "oauth" } });
    expect(check).toHaveBeenCalledOnce();
  });

  it("refuses a pass from another app or a browser session without asking Supabase", async () => {
    const check = vi.fn(async () => "czed@example.com");
    expect(await authenticateMcp(`Bearer ${pass({ client_id: "someone-else" })}`, oauthEnv, check)).toMatchObject({ ok: false, status: 401 });
    expect(await authenticateMcp(`Bearer ${pass({})}`, oauthEnv, check)).toMatchObject({ ok: false, status: 401 });
    expect(await authenticateMcp(`Bearer ${pass({ client_id: CLIENT, role: "anon" })}`, oauthEnv, check)).toMatchObject({ ok: false, status: 401 });
    expect(check).not.toHaveBeenCalled();
  });

  it("refuses a pass Supabase does not confirm, or whose email is not allowed", async () => {
    const t = `Bearer ${pass({ client_id: CLIENT })}`;
    expect(await authenticateMcp(t, oauthEnv, async () => null)).toMatchObject({ ok: false, status: 401 });
    expect(await authenticateMcp(t, oauthEnv, async () => "stranger@example.com")).toMatchObject({ ok: false, status: 401 });
  });

  it("asks Supabase once a minute per pass, not on every call", async () => {
    const check = vi.fn(async () => "czed@example.com");
    const t = `Bearer ${pass({ client_id: CLIENT, exp: Math.floor(Date.now() / 1000) + 3600 })}`;
    await authenticateMcp(t, oauthEnv, check);
    expect(await authenticateMcp(t, oauthEnv, check)).toMatchObject({ ok: true });
    expect(check).toHaveBeenCalledOnce();
  });

  it("refuses an expired pass and caps checks of forged ones", async () => {
    const check = vi.fn(async () => null);
    expect(await authenticateMcp(`Bearer ${pass({ client_id: CLIENT, exp: 1 })}`, oauthEnv, check)).toMatchObject({ ok: false });
    expect(check).not.toHaveBeenCalled();
    for (let i = 0; i < CALLS_PER_MINUTE + 5; i++) {
      await authenticateMcp(`Bearer ${pass({ client_id: CLIENT, n: i })}`, oauthEnv, check);
    }
    expect(check).toHaveBeenCalledTimes(CALLS_PER_MINUTE);
  });

  it("refuses every pass while the Claude-app door is off", async () => {
    const check = vi.fn(async () => "czed@example.com");
    const r = await authenticateMcp(`Bearer ${pass({ client_id: CLIENT })}`, env(`garreth@example.com=${hashToken(TOKEN)}`), check);
    expect(r).toMatchObject({ ok: false, status: 401 });
    expect(check).not.toHaveBeenCalled();
  });

  it("gives Claude-app users an export key only while the door is on and they are allowed", () => {
    const on = { MCP_OAUTH_CLIENT_ID: CLIENT, SUPABASE_SERVICE_ROLE_KEY: "service" };
    expect(exportKeyFor("czed@example.com", on)).not.toBeNull();
    expect(exportKeyFor("stranger@example.com", on)).toBeNull();
    expect(exportKeyFor("czed@example.com", { SUPABASE_SERVICE_ROLE_KEY: "service" })).toBeNull();
  });

  it("skips malformed entries instead of trusting them", async () => {
    const list = parseTokenList(`garreth@example.com=${hashToken(TOKEN)}, broken, nobody=abc, x@y.z=${"0".repeat(63)}`);
    expect(list.map((e) => e.email)).toEqual(["garreth@example.com"]);
  });
});

describe("MCP call limit", () => {
  afterEach(() => resetGate());

  it("stops a person after the per-minute limit and lets them back a minute later", async () => {
    const t = 1_000_000;
    for (let i = 0; i < CALLS_PER_MINUTE; i++) expect(underLimit("a@b.c", t + i)).toBe(true);
    expect(underLimit("a@b.c", t + CALLS_PER_MINUTE)).toBe(false);
    expect(underLimit("other@b.c", t)).toBe(true);
    expect(underLimit("a@b.c", t + 61_000 + CALLS_PER_MINUTE)).toBe(true);
  });
});
