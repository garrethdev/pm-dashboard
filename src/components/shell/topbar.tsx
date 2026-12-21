"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { usePathname, useRouter } from "next/navigation";
// The shape the bell endpoint returns, imported rather than restated. It was a
// second copy of the interface here until 2026-09-12, which is how `markKeys`
// could be added server-side and silently not exist on the client. `import
// type` is erased at build, so nothing from the server module reaches the
// bundle.
import type { NotificationItem } from "@/lib/data/notifications";
import { ArrowUpRight, Bell, CheckCircle2, Cloud, Smartphone } from "@/components/ui/icons";
import { FleetSwitch } from "@/components/shell/fleet-switch";
import { MobileNavTrigger } from "@/components/shell/mobile-nav";
import { FLEET_LABEL, type Fleet } from "@/lib/fleet";
import { displayNameOf } from "@/lib/people";
import { cn } from "@/lib/utils";

const SECTION_NAMES: Record<string, string> = {
  "": "Dashboard",
  accounts: "Accounts",
  inventory: "Inventory",
  generate: "Generate",
  trends: "Trends",
  "carousel-generator": "Carousel Generator",
  "comment-generator": "Comment Generator",
  "comment-strategy": "Comment Strategy",
  "content-calendar": "Content calendar",
  "content-types": "Content types",
  proxies: "Proxies & numbers",
  todo: "To-do",
  automation: "Automation",
  analytics: "Analytics",
  settings: "Settings",
};

/**
 * Breadcrumb label for a route segment. Unlisted routes fall back to a
 * Title-Cased segment rather than "Dashboard" — /analytics was missing from
 * the map and silently read as "Dashboard" instead of looking wrong.
 */
function sectionName(segment: string): string {
  if (SECTION_NAMES[segment]) return SECTION_NAMES[segment];
  if (!segment) return "Dashboard";
  return segment.charAt(0).toUpperCase() + segment.slice(1);
}

/**
 * Time-of-day greetings. Picked from the VIEWER's clock, so this has to run
 * after mount — computing it during SSR would render the server's hour and then
 * mismatch on hydration.
 */
const GREETINGS: { until: number; options: string[] }[] = [
  { until: 5, options: ["Night owl", "Burning the midnight oil", "Still up"] },
  { until: 9, options: ["Rise and shine", "Good morning", "Early start"] },
  { until: 12, options: ["Good morning"] },
  { until: 17, options: ["Good afternoon"] },
  { until: 21, options: ["Good evening"] },
  { until: 24, options: ["Good evening", "Winding down"] },
];

function greetingFor(now: Date): string {
  const hour = now.getHours();
  const band = GREETINGS.find((g) => hour < g.until) ?? GREETINGS[GREETINGS.length - 1];
  // Indexed by date rather than random so it stays put across re-renders but
  // still varies day to day.
  return band.options[now.getDate() % band.options.length];
}

/**
 * "14h", "3d", "2w". Runs on the viewer's clock, which is safe here because the
 * panel only ever renders after the feed has been fetched client-side — nothing
 * time-dependent reaches the server HTML.
 */
function timeAgo(iso: string): string {
  const seconds = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (seconds < 90) return "just now";
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d`;
  const weeks = Math.floor(days / 7);
  if (weeks < 5) return `${weeks}w`;
  return `${Math.floor(days / 30)}mo`;
}

/** The same two icons the fleet switch uses, so the pill and the switch read
 *  as the same idea. */
const FLEET_ICON = { cloud: Cloud, physical: Smartphone } as const;

/**
 * Which fleet a bell item came from (PF-20).
 *
 * The bell is the one surface that shows both fleets (Garreth, 2026-09-22), so
 * every row that belongs to one has to say so — otherwise a stuck post on a
 * real phone and a ban on a cloud phone look alike. Items about the machinery
 * rather than an account carry no fleet and get no pill.
 *
 * The icon alone would match the switch, but the switch is always on screen to
 * be read against a page; a row in a list has nothing to compare itself to, so
 * the word is there as well.
 */
function FleetPill({ fleet }: { fleet: Fleet }) {
  const Icon = FLEET_ICON[fleet];
  return (
    <span className="ml-1.5 inline-flex items-center gap-1 rounded-full border border-border px-2 py-0.5 align-[1px] text-[11px] font-medium whitespace-nowrap text-text-muted">
      <Icon className="size-3" />
      {FLEET_LABEL[fleet]}
    </span>
  );
}

export function Topbar({ userEmail, fleet }: { userEmail?: string; fleet?: Fleet }) {
  const pathname = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<NotificationItem[]>([]);
  // Read state comes from the server, per person. It used to live in
  // localStorage, which is keyed by scheme+host+port — so opening the Network
  // URL `next dev` prints instead of localhost, or a port fallback to 3001, or
  // a second machine, made everything already seen come back unread. Still per
  // person, not fleet-wide: one of us clearing the bell must not clear it for
  // everyone. Held separately from `items` so an optimistic mark survives the
  // next 20s poll landing before the write does.
  const [readIds, setReadIds] = useState<Set<string>>(new Set());
  const [greeting, setGreeting] = useState<string | null>(null);
  const name = displayNameOf(userEmail);

  useEffect(() => {
    // Deliberate post-mount setState: the greeting comes from the VIEWER's
    // clock. Computing it during render would bake the server's hour into the
    // HTML, and React keeps server text through hydration even when the warning
    // is suppressed — so the greeting would be wrong for anyone not in the
    // server's timezone.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setGreeting(greetingFor(new Date()));
    // Re-check every 10 min so a long-open tab crosses into the next band.
    const t = setInterval(() => setGreeting(greetingFor(new Date())), 600_000);
    return () => clearInterval(t);
  }, []);

  const panelRef = useRef<HTMLDivElement>(null);
  // The panel is portalled out of the header (see the render), so the
  // click-outside test needs its own handle on it.
  const popRef = useRef<HTMLDivElement>(null);
  const [anchor, setAnchor] = useState<React.CSSProperties | null>(null);
  /**
   * Place the panel under the bell. Below `sm:` it is wider than the gap
   * between the bell and the left edge of a phone, so hanging it off the
   * button put half of it past the screen — there it spans the viewport
   * instead, inset by the page gutter.
   */
  const place = useCallback(() => {
    const r = panelRef.current?.getBoundingClientRect();
    if (!r) return;
    setAnchor(
      window.innerWidth < 640
        ? { top: r.bottom + 8, left: 12, right: 12 }
        : { top: r.bottom + 8, right: window.innerWidth - r.right },
    );
  }, []);

  const section = sectionName(pathname.split("/")[1] ?? "");
  const initials = (userEmail ?? "?").slice(0, 2).toUpperCase();

  // Which items are new is worked out from `readIds` as it stands, before the
  // update. It used to be worked out INSIDE the setReadIds updater and checked
  // straight after; React runs that updater later, at the next render, so the
  // check always saw an empty list and returned before saving. The dot cleared
  // on screen and nothing reached the server: no read was saved for anyone
  // from 2026-09-12 to 2026-11-25, which is why everything came back unread on
  // every reload (Garreth, 2026-11-25).
  const markRead = useCallback((marking: NotificationItem[]) => {
    const fresh = marking.filter((i) => !readIds.has(i.id));
    if (fresh.length === 0) return;
    setReadIds((prev) => {
      const next = new Set(prev);
      fresh.forEach((i) => next.add(i.id));
      return next;
    });

    // Optimistic: the dot clears on click and the write follows.
    //
    // A failure used to be swallowed entirely, on the reasoning that the next
    // load would show the item unread again and that is the safe direction to
    // be wrong in. It is — but it is also indistinguishable from the bug it
    // causes: the item looks read, you close the app, and it is back. That is
    // the complaint Garreth raised on 2026-09-12, and no amount of reading the
    // code explains an individual case because nothing anywhere recorded that
    // the write failed. So a failed write now puts the dot straight back,
    // while the row is still on screen, and says so in the console.
    const keys = fresh.flatMap((i) => (i.markKeys?.length ? i.markKeys : [i.id]));
    void fetch("/api/notifications", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ids: keys }),
      cache: "no-store",
    })
      .then((res) => {
        if (res.ok) return;
        throw new Error(`mark-read HTTP ${res.status}`);
      })
      .catch((err: unknown) => {
        console.error("Could not save notification read state", err);
        setReadIds((prev) => {
          const next = new Set(prev);
          fresh.forEach((i) => next.delete(i.id));
          return next;
        });
      });
  }, [readIds]);

  /**
   * Open a bell item, switching fleet first when it belongs to the other one.
   *
   * The bell shows both fleets (PF-20), which creates a click the app could not
   * previously serve: /todo redirects to the dashboard unless the switch is on
   * Physical, so an overdue-post alert read from Cloud would have dropped you
   * on the homepage with no explanation. Rather than hide the item — the thing
   * Garreth ruled against — the click takes the switch with it.
   *
   * The navigation happens whether or not the switch saved. A cookie that did
   * not write leaves the destination showing the wrong fleet, which is visible
   * and recoverable; refusing to navigate would look like a dead row.
   */
  const openItem = useCallback(
    async (item: NotificationItem, href: string) => {
      markRead([item]);
      setOpen(false);
      if (item.fleet && fleet && item.fleet !== fleet) {
        await fetch("/api/fleet", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ fleet: item.fleet }),
        }).catch((err: unknown) => console.error("Could not switch fleet", err));
      }
      router.push(href as never);
      router.refresh();
    },
    [fleet, markRead, router],
  );

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/notifications", { cache: "no-store" });
      if (!res.ok) return;
      const data = (await res.json()) as { items?: NotificationItem[] };
      const next = data.items ?? [];
      setItems(next);
      // Union, not replace: a mark made moments ago may not be in this payload
      // yet, and dropping it would flash the dot back on.
      setReadIds((prev) => {
        const merged = new Set(prev);
        for (const i of next) if (i.read) merged.add(i.id);
        return merged.size === prev.size ? prev : merged;
      });
    } catch {
      /* ignore transient errors */
    }
  }, []);

  useEffect(() => {
    // Subscribing to an external system — the notifications endpoint — which
    // is exactly the case this rule exempts. The first call cannot wait for
    // the interval or the bell would be empty until it fired. Once a minute,
    // plus a re-read whenever the window regains focus (Garreth, 2026-09-26:
    // the app does not need constant polling).
    // Every two minutes since 2026-10-09, and a focus re-read only when the
    // last one is older than half a minute: the feed is cached a minute on the
    // server now, so asking more often only costs round trips.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
    let last = Date.now();
    const again = () => { last = Date.now(); void load(); };
    const t = setInterval(again, 120_000);
    const onFocus = () => { if (Date.now() - last > 30_000) again(); };
    window.addEventListener("focus", onFocus);
    return () => {
      clearInterval(t);
      window.removeEventListener("focus", onFocus);
    };
  }, [load]);

  useEffect(() => {
    if (!open) return;
    // Opening the panel is a deliberate "show me the latest": re-reading on
    // open is the point, not an accident of rendering.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
    const close = (e: MouseEvent) => {
      const t = e.target as Node;
      if (panelRef.current?.contains(t) || popRef.current?.contains(t)) return;
      setOpen(false);
    };
    document.addEventListener("mousedown", close);
    window.addEventListener("resize", place);
    return () => {
      document.removeEventListener("mousedown", close);
      window.removeEventListener("resize", place);
    };
  }, [open, load, place]);

  const unread = items.filter((i) => !readIds.has(i.id));
  const hasAlerts = unread.some((i) => i.severity === "critical" || i.severity === "warning");

  return (
    <header className="sticky top-0 z-20 flex items-center gap-3 border-b border-border bg-bg/40 px-4 py-3 backdrop-blur-xl md:gap-4 md:px-6">
      <MobileNavTrigger />
      {/* The brand half of the crumb goes below `sm:`. The drawer's own logo
          says whose dashboard this is, and at 375px the trail was competing
          with four round controls for one row. */}
      <div className="flex min-w-0 shrink items-baseline gap-1.5 text-sm">
        <span className="hidden text-text-muted sm:inline">Peptide Miracles</span>
        <span className="hidden text-text-muted sm:inline">/</span>
        <span className="truncate font-medium">{section}</span>
      </div>

      <div className="flex flex-1 shrink-0 items-center justify-end gap-3">
        {greeting && (
          <span className="hidden truncate text-sm font-semibold text-text-primary sm:inline">
            {greeting}
            {name ? `, ${name}` : ""}
          </span>
        )}
        {fleet && <FleetSwitch fleet={fleet} />}

        <div className="relative" ref={panelRef}>
          <button
            onClick={() => {
              place();
              setOpen((o) => !o);
            }}
            title="Notifications"
            className="relative flex size-9 items-center justify-center rounded-full border border-border bg-card text-text-muted transition-colors hover:text-text-primary"
          >
            <Bell className="size-4" />
            {unread.length > 0 && (
              <span
                className={`absolute right-2 top-2 size-2 rounded-full ${hasAlerts ? "bg-danger" : "bg-info"}`}
              />
            )}
          </button>

          {/* Portalled to <body>, not rendered in place. The header carries its
              own backdrop-filter, which makes it a backdrop root: a descendant
              can only blur what the header itself painted, i.e. nothing. Moving
              the panel out is what lets it blur the page behind it. */}
          {open &&
            anchor &&
            createPortal(
              <div
                ref={popRef}
                style={anchor}
                className="fixed z-50 max-h-[70vh] w-auto overflow-y-auto rounded-nested border border-border glass-overlay p-2 sm:w-96"
              >
                <div className="flex items-center justify-between px-3 pb-2 pt-1.5">
                  <span className="text-sm font-semibold">Notifications</span>
                  {unread.length > 0 ? (
                    <button
                      onClick={() => markRead(items)}
                      className="text-xs font-medium text-accent hover:opacity-80"
                    >
                      Mark all read ({unread.length})
                    </button>
                  ) : (
                    <span className="text-xs text-text-muted">All read</span>
                  )}
                </div>
                {items.length > 0 ? (
                  <div className="flex flex-col divide-y divide-border">
                    {items.map((item) => {
                      const isUnread = !readIds.has(item.id);
                      const inner = (
                        <div className="flex gap-2 py-2.5">
                          {/* Unread marker holds its column either way, so titles
                            stay aligned as items are read. Red when the item is
                            critical: PF-12's overdue post had to read as a fault
                            rather than as news (Garreth, 2026-09-22), and the dot
                            is the one mark every row already carries. It colours
                            the older critical items too — a warmup cohort failing
                            fleet-wide has always been critical and never looked
                            it. */}
                          <span
                            aria-hidden
                            className={cn(
                              "mt-1.5 size-1.5 shrink-0 rounded-full",
                              !isUnread
                                ? "bg-transparent"
                                : item.severity === "critical"
                                  ? "bg-danger-deep"
                                  : "bg-accent",
                            )}
                          />
                          <div className="flex min-w-0 flex-1 flex-col gap-1">
                            <div className="flex items-start gap-2">
                              {/* The category pill sits inline so it trails the
                                last word of a title that wraps, rather than
                                holding a column of its own. */}
                              <span
                                className={cn(
                                  "min-w-0 flex-1 text-sm",
                                  isUnread ? "font-semibold" : "font-normal text-text-muted",
                                )}
                              >
                                {item.title}
                                <span className="ml-2 inline-block rounded-full bg-text-muted/10 px-2 py-0.5 align-[1px] text-[11px] font-medium whitespace-nowrap text-text-muted">
                                  {item.category}
                                </span>
                                {item.fleet && <FleetPill fleet={item.fleet} />}
                              </span>
                              {item.href && (
                                <ArrowUpRight className="mt-0.5 size-3.5 shrink-0 text-accent" />
                              )}
                            </div>
                            {item.body && <p className="text-xs text-text-muted">{item.body}</p>}
                            <span className="text-[11px] text-text-muted/70">
                              {timeAgo(item.at)}
                            </span>
                          </div>
                        </div>
                      );
                      const href = item.href;
                      return href ? (
                        <Link
                          key={item.id}
                          href={href as never}
                          onClick={(e) => {
                            // Kept as a real link — middle-click and "open in
                            // new tab" still work, and they land on whatever
                            // fleet that tab already has, which is the same
                            // answer the app gives anywhere else.
                            e.preventDefault();
                            void openItem(item, href);
                          }}
                          className="rounded-[10px] px-3 transition-colors hover:bg-card-raised"
                        >
                          {inner}
                        </Link>
                      ) : (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => markRead([item])}
                          className="rounded-[10px] px-3 text-left transition-colors hover:bg-card-raised"
                        >
                          {inner}
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <p className="flex items-center gap-1.5 px-3 py-2.5 text-sm text-text-muted">
                    <CheckCircle2 className="size-4 text-ok" /> No notifications
                  </p>
                )}
              </div>,
              document.body,
            )}
        </div>

        <span
          title={userEmail}
          className="flex size-9 items-center justify-center rounded-full bg-accent-soft text-xs font-semibold text-accent"
        >
          {initials}
        </span>
      </div>
    </header>
  );
}
