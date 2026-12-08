import Link from "next/link";
import { BookOpen, Globe, UserPlus } from "@/components/ui/icons";
import { RESOURCES } from "@/lib/resources";

/*
 * Resources (Garreth, 2026-11-03): links to the reference documents the
 * content pipeline is built on. Each is a live Claude Doc, edited there, so
 * this page never holds a copy that could go stale. The list is in
 * src/lib/resources. Access codes for outside tools come from Vercel
 * environment variables (the repo is public), read here on the server.
 */

export default function ResourcesPage() {
  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-lg font-semibold">Resources</h1>
      <div className="grid gap-3 sm:grid-cols-2">
        {RESOURCES.map((r) => {
          const Icon = r.internal ? UserPlus : r.site ? Globe : BookOpen;
          const codes = r.codesEnv ? (process.env[r.codesEnv] ?? "").split(",").map((c) => c.trim()).filter(Boolean) : [];
          const linkText = r.internal ? "Open page →" : r.site ? "Open site ↗" : "Open doc ↗";
          const cls =
            "flex gap-3 rounded-card border border-border bg-card p-4 shadow-card transition-colors hover:border-accent/60";
          // A card with access codes is not one big link, so the codes can be
          // selected and copied; only its "Open site" line links out.
          if (r.codesEnv) {
            return (
              <div key={r.url} className={cls}>
                <Icon className="mt-0.5 size-5 shrink-0 text-text-muted" />
                <div>
                  <div className="font-medium">{r.title}</div>
                  <div className="mt-1 text-sm text-text-muted">{r.summary}</div>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {codes.length > 0 ? (
                      codes.map((c) => (
                        <code key={c} className="rounded border border-border px-2 py-0.5 font-mono text-xs select-all">
                          {c}
                        </code>
                      ))
                    ) : (
                      <span className="text-xs text-text-muted">No access codes set</span>
                    )}
                  </div>
                  <a href={r.url} target="_blank" rel="noreferrer" className="mt-2 inline-block text-xs text-accent">
                    {linkText}
                  </a>
                </div>
              </div>
            );
          }
          const body = (
            <>
              <Icon className="mt-0.5 size-5 shrink-0 text-text-muted" />
              <div>
                <div className="font-medium">{r.title}</div>
                <div className="mt-1 text-sm text-text-muted">{r.summary}</div>
                <div className="mt-2 text-xs text-accent">{linkText}</div>
              </div>
            </>
          );
          return r.internal ? (
            <Link key={r.url} href={r.url} className={cls}>
              {body}
            </Link>
          ) : (
            <a key={r.url} href={r.url} target="_blank" rel="noreferrer" className={cls}>
              {body}
            </a>
          );
        })}
      </div>
    </div>
  );
}
