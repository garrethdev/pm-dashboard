import Image from "next/image";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { isEmailAllowed } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

/**
 * The Claude apps' sign-in page (MCP phase 3, 2026-12-03). Supabase Auth sends
 * the person here with `authorization_id` after Claude asks to connect; Allow
 * hands Claude a login pass for the read-only MCP, Deny tells Claude no.
 *
 * Behind the usual sign-in: proxy.ts sends anyone not signed in, or not in
 * ALLOWED_EMAILS, to /login first, and brings them back here afterwards. Only
 * the one registered client (MCP_OAUTH_CLIENT_ID, "Claude") can be allowed.
 * Set as the Authorization Path in Supabase → Authentication → OAuth Server.
 */

async function decide(formData: FormData) {
  "use server";
  const id = String(formData.get("authorization_id") ?? "");
  const allow = formData.get("decision") === "allow";
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user || !isEmailAllowed(user.email)) redirect("/login?error=not-allowed");

  if (allow) {
    // Look again rather than trust the form: only our own client is allowed.
    const details = await supabase.auth.oauth.getAuthorizationDetails(id);
    if (details.error || !details.data || !("client" in details.data) || details.data.client.id !== process.env.MCP_OAUTH_CLIENT_ID) {
      redirect(`/oauth/consent?authorization_id=${encodeURIComponent(id)}`);
    }
  }
  const result = allow
    ? await supabase.auth.oauth.approveAuthorization(id, { skipBrowserRedirect: true })
    : await supabase.auth.oauth.denyAuthorization(id, { skipBrowserRedirect: true });
  if (result.error || !result.data?.redirect_url) {
    redirect(`/oauth/consent?authorization_id=${encodeURIComponent(id)}`);
  }
  redirect(result.data.redirect_url);
}

function Message({ text }: { text: string }) {
  return <p className="text-sm text-text-muted">{text}</p>;
}

async function ConsentState({ searchParams }: { searchParams: Promise<{ authorization_id?: string }> }) {
  const { authorization_id: id } = await searchParams;
  if (!id) return <Message text="This sign-in link is incomplete. Start again from Claude." />;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user || !isEmailAllowed(user.email)) redirect("/login?error=not-allowed");

  const { data, error } = await supabase.auth.oauth.getAuthorizationDetails(id);
  if (error || !data) return <Message text="This sign-in request has expired. Start again from Claude." />;
  // Already allowed before: Supabase answers with where to send them straight away.
  if (!("client" in data)) redirect(data.redirect_url);
  if (data.client.id !== process.env.MCP_OAUTH_CLIENT_ID) {
    return <Message text="This app cannot connect to the PM Dashboard." />;
  }

  return (
    <form action={decide} className="flex flex-col gap-9">
      <input type="hidden" name="authorization_id" value={id} />
      <div className="flex flex-col gap-2">
        <h1 className="text-lg font-semibold">Connect {data.client.name}</h1>
        <p className="text-sm text-text-muted">Read-only access as {user.email}</p>
      </div>
      <div className="flex flex-col gap-3">
        <button
          type="submit"
          name="decision"
          value="allow"
          className="rounded-nested bg-accent px-3 py-3 text-sm font-semibold text-bg transition-opacity hover:opacity-90"
        >
          Allow
        </button>
        <button
          type="submit"
          name="decision"
          value="deny"
          className="rounded-nested border border-border px-3 py-3 text-sm text-text-muted transition-colors hover:text-text"
        >
          Deny
        </button>
      </div>
    </form>
  );
}

export default function OAuthConsentPage({ searchParams }: { searchParams: Promise<{ authorization_id?: string }> }) {
  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden px-4">
      <div className="relative z-10 flex w-full max-w-sm flex-col gap-9 rounded-card border border-border bg-card/90 px-9 py-14 shadow-card backdrop-blur-xl">
        <div className="flex flex-col gap-2">
          <Image src="/logo-white.svg" alt="Peptide Miracles" width={816} height={287} priority className="dark-only h-14 w-auto" />
          <Image src="/logo-black.svg" alt="Peptide Miracles" width={816} height={287} priority className="light-only h-14 w-auto" />
        </div>
        <Suspense fallback={null}>
          <ConsentState searchParams={searchParams} />
        </Suspense>
      </div>
    </div>
  );
}
