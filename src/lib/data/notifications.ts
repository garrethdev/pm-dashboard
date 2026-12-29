import { createHash } from "node:crypto";
import { NOTIFICATIONS_TAG, TTL, cachedFetcher } from "@/lib/data/cache";
import { sbRest } from "@/lib/data/supabase";
import { getOpenDeliveries } from "@/lib/data/post-deliveries";
import { OVERDUE_HOURS, getTodoBoard } from "@/lib/data/todo";
import { getDaysOff, workingMsBetween } from "@/lib/data/work-week";
import { dayRangeET } from "@/lib/data/warmup-sessions";
import { getAllAutomatedOverdue, type OverdueAccount } from "@/lib/data/warmup-runs";
import { AUTOMATED_WARMUP_OVERDUE_DAYS } from "@/lib/data/warmup-run-state";
import { pipelineNotifications } from "@/lib/data/pipeline-health";
import { getN8nHealth, type N8nHealth } from "@/lib/data/n8n-health";
import { fleetOfEntity, getPhysicalProfiles } from "@/lib/data/fleet-accounts";
import { getCachedAirState, versionDay, versionParts, type AirState } from "@/lib/data/robot-updates";
import {
  getPhonesNeedingRestart,
  phoneRestartKey,
  phoneRestartText,
  type PhoneNeedingRestart,
} from "@/lib/data/phone-restart";
import { getAiCreditOut, type AiCreditOut } from "@/lib/data/robot-ai-credit";
import { getWaitingSets, type WaitingSets } from "@/lib/data/comment-strategy";
import type { Fleet } from "@/lib/fleet";
import {
  categoryLabel,
  joinList,
  parseLegacyRetireBody,
  retireBody,
  retireTitle,
} from "@/lib/data/notification-copy";

/** A single bell item. Retire completions are stored; warmup fails are recomputed. */
export interface NotificationItem {
  id: string;
  /**
   * The stored type. Deliberately open: the bell gains kinds over time
   * (proxy_replace joined retire and warmup_fail on 2026-09-12) and a union
   * here would have to be widened for each one, in a file that does not
   * otherwise care what the kind is.
   */
  type: string;
  severity: "critical" | "warning" | "success" | "info";
  /** Which part of the system it came from, e.g. "Post-Ban". Shown as a pill. */
  category: string;
  title: string;
  body: string | null;
  target: string | null;
  href?: string;
  at: string;
  /**
   * Which fleet this item is about, named on the row (PF-20).
   *
   * The bell shows BOTH fleets whatever the switch is set to (Garreth,
   * 2026-09-22) — it is the one surface that does, because a ban or a stuck
   * post is news to whoever is looking, not only to whoever happens to have
   * the right fleet selected. That only works if each row says which fleet it
   * came from, which is what this is.
   *
   * `undefined` means the item is about no single account — an n8n workflow, a
   * dead data feed, a scheduled job — and names no fleet, because inventing one
   * for it would be a guess.
   */
  fleet?: Fleet;
  /** Whether THIS viewer has seen it. Per person, not fleet-wide. */
  read: boolean;
  /**
   * What to write to `notification_reads` when this is marked read, and what
   * is looked up to decide `read`. Usually just `[id]`.
   *
   * It exists for the recomputed alerts, whose id carries a hash of the
   * accounts involved. Keying read state on that id meant any change to the
   * set — one account recovering, one more starting to fail — produced a new
   * id and the alert came back unread, which is the "I read it and it came
   * back" complaint (Garreth, 2026-09-12). Marking one key per account instead
   * makes the group read once every account in it has been seen, so a
   * *shrinking* cohort stays read and only a genuinely new account re-alerts.
   */
  markKeys: string[];
}

interface StoredRow {
  id: number;
  at: string;
  type: string;
  severity: string;
  title: string;
  body: string | null;
  target: string | null;
  read: boolean;
}

interface WarmupFailRow {
  geelark_profile: string;
  last_resolved_fail_code: string | null;
  last_resolved_fail_desc: string | null;
  recent_resolved_failures: number;
  days_since_success: number | null;
}

const FAIL_REASON: Record<string, string> = {
  "29996": "proxy detection failed",
  "29997": "insufficient GeeLark balance",
  "29998": "cloud phone deleted",
  "40020": "unknown GeeLark error",
};

/**
 * Warmup-failing accounts (handover): active, last 2 resolved warmups both
 * failed, and no recent success. Grouped by fail_code so a shared cause is
 * obvious (e.g. a cluster of 29997 = empty wallet). Stateless recompute.
 *
 * Grouped by FLEET as well as by fail code (PF-20), so every item can name one
 * fleet. A cohort can genuinely straddle the two: only Geelark warmups can
 * fail — there is no such thing as a failed manual session — but an account
 * that moved to a real phone keeps the Geelark failures behind it, and the
 * rule for every per-fleet number is that an account's history follows the
 * account (Garreth, 2026-09-18). Read state is unaffected by the split, because
 * it is keyed per account rather than per cohort.
 */
async function warmupFailNotifications(
  physical: ReadonlySet<string>,
): Promise<NotificationItem[]> {
  // Pull active-account warmup health; the view already resolves outcomes.
  const rows = await sbRest<WarmupFailRow[]>(
    "v_account_warmup_health?select=geelark_profile,last_resolved_fail_code,last_resolved_fail_desc,recent_resolved_failures,days_since_success&recent_resolved_failures=gte.2",
  );
  // Keep only accounts that are active AND haven't succeeded recently.
  // No character filter: a newly-recorded account has a blank character until
  // someone assigns one, and silently skipping its warmup failures is exactly
  // the window where a broken setup goes unnoticed. Same bug class as the
  // Active-accounts pulse pill (fixed 2026-09-03).
  const active = await sbRest<{ geelark_profile: string }[]>(
    "accounts?select=geelark_profile&is_active=eq.true",
  );
  const activeSet = new Set(active.map((a) => a.geelark_profile));

  const failing = rows.filter(
    (r) =>
      activeSet.has(r.geelark_profile) &&
      (r.days_since_success === null || r.days_since_success >= 3),
  );

  // Group by fail_code, then by the fleet the account sits in today.
  const byCode = new Map<string, WarmupFailRow[]>();
  for (const r of failing) {
    const code = r.last_resolved_fail_code ?? "unknown";
    const fleet = fleetOfEntity(r.geelark_profile, physical) ?? "cloud";
    const key = `${code}|${fleet}`;
    (byCode.get(key) ?? byCode.set(key, []).get(key)!).push(r);
  }

  const items: NotificationItem[] = [];
  for (const [key, group] of byCode) {
    const [code, fleet] = key.split("|") as [string, Fleet];
    const reason = FAIL_REASON[code] ?? group[0]?.last_resolved_fail_desc ?? "warmup failing";
    const profiles = group.map((g) => g.geelark_profile.replace("Profile ", "P")).sort();
    const fleetWide = group.length >= 3;
    items.push({
      fleet,
      // The cohort is part of the identity, not just the payload. These alerts
      // are recomputed rather than stored, so a bare `warmup_fail:29997` would
      // stay read forever once dismissed — including when a different set of
      // accounts starts failing for the same reason. That was survivable while
      // read state was per-browser and easily lost; now that it is durable, a
      // changed cohort has to read as a new alert.
      id: `warmup_fail:${code}:${fleet}:${createHash("sha1").update(profiles.join(",")).digest("hex").slice(0, 8)}`,
      // One key per account, not one per cohort — see markKeys on the
      // interface. The id stays cohort-shaped because React needs a key that
      // changes when the row's content does.
      markKeys: group.map((g) => `warmup_fail:${code}:${g.geelark_profile}`),
      type: "warmup_fail",
      category: categoryLabel("warmup_fail"),
      severity: fleetWide ? "critical" : "warning",
      title: `${group.length} account${group.length === 1 ? "" : "s"} failing warmup`,
      // The reason IS the status here, so it leads the sentence rather than
      // sitting in a pill. Six names then a count: past that the list stops
      // being readable and the shared-cause note is the useful part anyway.
      body:
        `${reason.charAt(0).toUpperCase()}${reason.slice(1)} on ` +
        joinList(
          profiles.length > 6 ? [...profiles.slice(0, 6), `${profiles.length - 6} more`] : profiles,
        ) +
        (fleetWide ? ", likely one shared cause" : ""),
      target: code,
      href: "/accounts",
      at: new Date().toISOString(),
      read: false,
    });
  }
  return items;
}

/** The New York calendar date of an instant, as YYYY-MM-DD. */
function etDayOf(d: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(d);
}

function plural(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}

/**
 * The phone farm's two bell items — PF-12.
 *
 * PF-12 was written as an n8n job that emailed a morning reminder and a
 * stuck-post alert. Garreth replaced the email with the bell (2026-09-22), and
 * that turned out to suit the work better: both of these are CONDITIONS rather
 * than events, so they belong with the recomputed half of this file, next to
 * the warmup failures, not in `dashboard_notifications`. Neither needs a row
 * written at midnight, and both clear themselves the moment the work is done —
 * there is nothing to tidy up when Yurie finishes her list.
 *
 * ONE — today's work. A single item for the whole day (Garreth, 2026-09-22),
 * not one per phone, counting posts and warmups together because that is the
 * number she sees when the page opens. Its key carries the New York date, so
 * marking it read clears it for today and tomorrow's arrives as a new item.
 *
 * TWO — posts gone stale. Its own item, in red, because "here is today's work"
 * is routine and "this has sat for a day" is a fault, and folding the second
 * into the first is how a fault gets skimmed past. Keyed per delivery like the
 * warmup cohort, so a newly stuck post reopens it and one that gets posted
 * does not drag the others back.
 *
 * ABOUT Physical, SHOWN in both (Garreth, 2026-09-22, settling PF-20). These
 * were built Physical-only that morning and hidden from anyone with the switch
 * on Cloud. PF-20 asked whether the bell should follow the switch at all, and
 * he chose the other way: the bell shows both fleets and names which. So the
 * work still only ever happens on real phones — these two items are always
 * `fleet: "physical"` — but sitting in Cloud no longer hides a stuck post from
 * you, which was the risk the Physical-only version carried.
 *
 * The cost is that both reads now run for every viewer rather than only for
 * Physical ones. Both are already guarded, and they run alongside the other
 * sources rather than after them, so a slow to-do read delays nobody's bell.
 */
async function todoNotifications(): Promise<NotificationItem[]> {
  const now = new Date();
  const { from: dayStart } = dayRangeET(0, now);
  const day = etDayOf(dayStart);

  const [board, open] = await Promise.all([
    getTodoBoard(0),
    getOpenDeliveries().catch(() => []),
  ]);

  const items: NotificationItem[] = [];

  // --- One: what is still outstanding today -------------------------------
  // Counted off the list itself, so whatever the list asks for is what this
  // counts — including a paused account's hand warmups (Garreth, 2026-09-23).
  let posts = 0;
  let warmups = 0;
  const phones = new Set<string>();
  // Every delivery the list is actually showing today, so the overdue item
  // below can tell a stuck post apart from a stranded one.
  const onList = new Set<string>();

  for (const device of board.devices) {
    for (const account of device.accounts) {
      for (const item of account.items) {
        if (item.kind === "post") onList.add(item.id);
        if (item.status !== "todo") continue;
        // An Automated account's warmups sit on the list as items nobody can
        // tick (P4). They are the script's work, not a person's, so counting
        // them here would ask Yurie for something she cannot do.
        if (item.automated) continue;
        if (item.kind === "post") posts += 1;
        else warmups += 1;
        phones.add(device.id);
      }
    }
  }

  const total = posts + warmups;
  if (total > 0) {
    // The count is one number because that is what the page shows; the
    // breakdown goes in the body, where it explains the number without
    // splitting the item in two.
    const parts: string[] = [];
    if (posts > 0) parts.push(plural(posts, "post"));
    if (warmups > 0) parts.push(plural(warmups, "warmup"));
    items.push({
      // The work itself is only ever on real phones, whoever is looking.
      fleet: "physical",
      id: `todo_today:${day}`,
      // Dated, so today's can be dismissed and tomorrow's still arrives.
      markKeys: [`todo_today:${day}`],
      type: "todo_today",
      category: categoryLabel("todo_today"),
      severity: "info",
      title: `${plural(total, "thing")} to do today`,
      body: `${joinList(parts)}, across ${plural(phones.size, "phone")}`,
      target: null,
      href: "/todo",
      // The start of the New York day rather than the moment this ran: a
      // timestamp that moved on every read would reshuffle the feed under
      // somebody reading it.
      at: dayStart.toISOString(),
      read: false,
    });
  }

  // --- Two: posts that have gone stale ------------------------------------
  // In working hours: the day off does not count (2026-10-16). And not on the
  // day off itself, when the list shows no open posts on purpose and every
  // one would wrongly read as dropped off it; they come back the next day.
  const daysOff = await getDaysOff();
  // From when the post was due, not when it was handed out: since 2026-10-27
  // a post can be handed out days ahead of its day.
  const waitedMs = (d: { dueAt: string }) => workingMsBetween(new Date(d.dueAt), now, daysOff);
  const overdue = board.dayOff
    ? []
    : open
        .filter((d) => waitedMs(d) >= OVERDUE_HOURS * 3_600_000)
        .sort((a, b) => a.dueAt.localeCompare(b.dueAt));

  if (overdue.length > 0) {
    const oldest = overdue[0]!;
    const hours = Math.floor(waitedMs(oldest) / 3_600_000);
    const waited = hours >= 48 ? plural(Math.floor(hours / 24), "day") : plural(hours, "hour");
    // A post stops carrying over after three days (todo.ts), so it can be
    // queued, overdue, and no longer on the list at all. That is the worst
    // case, not an edge case — nothing else in the app would show it — so the
    // body says so rather than sending somebody to a page it is missing from.
    const stranded = overdue.filter((d) => !onList.has(`d${d.id}`)).length;
    const waiting = `The oldest has been waiting ${waited}`;
    let body: string;
    if (stranded === 0) {
      body = waiting;
    } else if (stranded < overdue.length) {
      body =
        `${waiting}. ${stranded} of them ${stranded === 1 ? "is" : "are"} past the ` +
        "three-day carry-over and no longer on the to-do list";
    } else if (overdue.length === 1) {
      body = `Waiting ${waited}, and past the three-day carry-over, so it is no longer on the to-do list`;
    } else {
      body = `${waiting}, and all are past the three-day carry-over, so the to-do list no longer shows them`;
    }
    const ids = overdue.map((d) => String(d.id)).sort();
    items.push({
      fleet: "physical",
      id: `todo_overdue:${createHash("sha1").update(ids.join(",")).digest("hex").slice(0, 8)}`,
      // One key per delivery, the same reasoning as the warmup cohort above:
      // a shrinking set stays read, a genuinely new stuck post re-alerts.
      markKeys: overdue.map((d) => `todo_overdue:${d.id}`),
      type: "todo_overdue",
      category: categoryLabel("todo_overdue"),
      severity: "critical",
      title: `${plural(overdue.length, "post")} overdue`,
      body,
      target: null,
      href: "/todo",
      at: oldest.createdAt,
      read: false,
    });
  }

  return items;
}

/**
 * Automated accounts gone three days without a finished warmup — PF-13
 * (Garreth, 2026-09-28: "3 days no warmup = problem", then "add that as a
 * notification").
 *
 * Why the bell: an Automated account is nobody's work on the To-do list, and
 * a PAUSED one is not on it at all (his call the same day), so a warmup
 * script that has quietly died would otherwise only show on pages somebody
 * has to think to open. The account's page and its phone's line say the same
 * thing in red; this is what makes somebody go and look.
 *
 * One item for all of them, like the warmup failures: several accounts going
 * quiet together is one fault — the script — not several. Three or more is
 * red for the same reason the failure cohort is. Keyed per account AND per
 * streak (`since`), so dismissing it holds while those accounts stay behind,
 * a newly overdue account reopens it, and an account that recovers and later
 * falls behind again counts as new.
 */
export function warmupOverdueItem(
  accounts: OverdueAccount[],
  now: Date = new Date(),
): NotificationItem | null {
  if (accounts.length === 0) return null;
  const sorted = [...accounts].sort((a, b) => b.days - a.days || a.id.localeCompare(b.id));
  const name = (a: OverdueAccount) => (a.username ? `@${a.username}` : (a.profile ?? `Account ${a.id}`));
  const listed = sorted.map((a) => `${name(a)} (${plural(a.days, "day")})`);
  const one = sorted.length === 1 ? sorted[0]! : null;
  const profile = one?.profile?.replace(/\D/g, "");
  return {
    fleet: "physical",
    id: `warmup_overdue:${createHash("sha1").update(sorted.map((a) => `${a.id}@${a.since}`).join(",")).digest("hex").slice(0, 8)}`,
    markKeys: sorted.map((a) => `warmup_overdue:${a.id}:${a.since}`),
    type: "warmup_overdue",
    category: categoryLabel("warmup_overdue"),
    severity: sorted.length >= 3 ? "critical" : "warning",
    title: one
      ? `${name(one)} not warmed in ${plural(one.days, "day")}`
      : `${sorted.length} automated accounts not warmed in ${AUTOMATED_WARMUP_OVERDUE_DAYS}+ days`,
    body:
      (one
        ? "Set to Automated, so nobody is asked to warm it"
        : joinList(listed.length > 6 ? [...listed.slice(0, 6), `${listed.length - 6} more`] : listed)) +
      ". The warmup script may have stopped",
    target: null,
    href: profile ? `/accounts/${profile}` : "/accounts",
    // The start of today in New York, like the day's to-do item: steady
    // across reads, and it does not print a second, different day count
    // beside the title's (the last warmup's timestamp read "4d" against a
    // title that counts 5 New York days).
    at: dayRangeET(0, now).from.toISOString(),
    read: false,
  };
}

async function warmupOverdueNotifications(): Promise<NotificationItem[]> {
  const item = warmupOverdueItem(await getAllAutomatedOverdue());
  return item ? [item] : [];
}

/** "Sep 25, 10:00 pm" in New York. */
function etWhen(iso: string): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  })
    .format(new Date(iso))
    .replace(" AM", " am")
    .replace(" PM", " pm");
}

/**
 * n8n has stopped running workflows (Garreth, 2026-09-28).
 *
 * The 2026-09 outage ran for over two days with the dashboard silent: every
 * scheduled run was refused because the plan's execution limit was reached.
 * One red item, naming n8n's own reason and the last time anything finished.
 * It names no fleet: it is about the automation, not an account.
 *
 * Keyed on the last success, so dismissing it holds for the whole outage and
 * the next outage (after a success in between) arrives as a new item.
 */
export function n8nDownItem(health: N8nHealth, now: Date = new Date()): NotificationItem | null {
  const o = health.outage;
  if (!o) return null;
  const since = o.lastSuccessAt
    ? `Nothing has finished since ${etWhen(o.lastSuccessAt)}`
    : "Nothing has finished recently";
  return {
    id: `n8n_down:${o.lastSuccessAt ?? "unknown"}`,
    markKeys: [`n8n_down:${o.lastSuccessAt ?? "unknown"}`],
    type: "n8n_down",
    category: categoryLabel("n8n_down"),
    severity: "critical",
    title: "n8n is not running workflows",
    body: o.reason ? `${o.reason}. ${since}` : `Every recent run failed. ${since}`,
    target: null,
    href: "/automation",
    at: o.lastSuccessAt ?? now.toISOString(),
    read: false,
  };
}

async function n8nNotifications(): Promise<NotificationItem[]> {
  const item = n8nDownItem((await getN8nHealth()).data);
  return item ? [item] : [];
}

/**
 * A robot update is waiting (2026-11-27): the newest version on Settings ->
 * Robot updates is not what the Air's warmup reports say it runs. Updates
 * used to be missed for days with nobody knowing (the Air was still on the
 * 26 November version after the 27 November one was sent).
 *
 * Keyed on the newest version, so dismissing it holds until the next one is
 * published, and it goes by itself once a report shows the new version.
 */
export function robotUpdateItem(state: AirState): NotificationItem | null {
  if (state.kind !== "behind") return null;
  const { latest, air } = state;
  const parts = versionParts(air.version);
  const onAir = parts ? `${versionDay(air.version)} (${parts.code})` : `"${air.version}"`;
  return {
    fleet: "physical",
    id: `robot_update:${latest.version}`,
    markKeys: [`robot_update:${latest.version}`],
    type: "robot_update",
    category: categoryLabel("robot_update"),
    severity: "warning",
    title: `Robot update waiting: ${latest.label}`,
    body: `The Air is still on the ${onAir} version`,
    target: null,
    href: `/settings/robot-updates/${encodeURIComponent(latest.version)}`,
    at: latest.publishedAt,
    read: false,
  };
}

async function robotUpdateNotifications(): Promise<NotificationItem[]> {
  const item = robotUpdateItem(await getCachedAirState());
  return item ? [item] : [];
}

/**
 * A phone needs a restart (Czedrick, 2026-12-15): the robot stopped with
 * `phone_needs_restart` because Xcode cannot put its developer disk image on
 * the phone (phone-restart.ts). Red: no warmup runs on that phone until a
 * person restarts it. Goes by itself once the phone's agent runs again.
 */
export function phoneRestartItem(p: PhoneNeedingRestart): NotificationItem {
  const key = phoneRestartKey(p);
  const { title, body } = phoneRestartText(p);
  return {
    fleet: "physical",
    id: key,
    markKeys: [key],
    type: "phone_restart",
    category: categoryLabel("phone_restart"),
    severity: "critical",
    title,
    body,
    target: null,
    href: "/warmups",
    at: p.lastAt,
    read: false,
  };
}

async function phoneRestartNotifications(): Promise<NotificationItem[]> {
  return (await getPhonesNeedingRestart()).map(phoneRestartItem);
}

/**
 * The robot's AI is out of credit (2026-12-23, robot-ai-credit.ts). Red: every
 * warmup still says it finished, but likes, saves and follows nothing. Goes by
 * itself with the first warmup whose AI answers again.
 */
export function robotAiCreditItem(c: AiCreditOut): NotificationItem {
  const key = `robot_ai_credit:${c.sinceReportId}`;
  return {
    fleet: "physical",
    id: key,
    markKeys: [key],
    type: "robot_ai_credit",
    category: categoryLabel("robot_ai_credit"),
    severity: "critical",
    title: "The robot's AI is out of credit",
    body:
      `Since ${etWhen(c.since)} ET, ${plural(c.warmups, "warmup")}: the robot scrolls but likes, saves and follows nothing, ` +
      "and cannot get past a screen it does not know. Add credit at openrouter.ai/settings/credits",
    target: null,
    href: "/warmups",
    at: c.lastAt,
    read: false,
  };
}

async function robotAiCreditNotifications(): Promise<NotificationItem[]> {
  const out = await getAiCreditOut();
  return out ? [robotAiCreditItem(out)] : [];
}

/**
 * Comments waiting for a yes, and comments the writer could not finish
 * (2026-12-29). The first bought set waited 7 hours for its approval, and the
 * day's stronger post never reached the To-do because its writing failed.
 * Comments help most in a post's first hours, so both are said here. Keyed per
 * set: a new one reopens the item, a decided one does not.
 */
export function commentSetItems(w: WaitingSets, now: Date = new Date()): NotificationItem[] {
  const items: NotificationItem[] = [];
  const base = { fleet: "physical" as const, severity: "warning" as const, target: null, at: now.toISOString(), read: false };
  if (w.toApprove.length) {
    const first = w.toApprove.map((s) => s.closesAt).sort()[0]!;
    const ids = w.toApprove.map((s) => s.id).sort();
    items.push({
      ...base,
      id: `comments_to_approve:${createHash("sha1").update(ids.join(",")).digest("hex").slice(0, 8)}`,
      markKeys: ids.map((id) => `comments_to_approve:${id}`),
      type: "comments_to_approve",
      category: categoryLabel("comments_to_approve"),
      title: `${plural(ids.length, "post")} waiting for comment approval`,
      body: `${ids.length === 1 ? "Approve it" : "Approve the first"} by ${etWhen(first)} ET`,
      href: "/todo",
    });
  }
  if (w.failed.length) {
    const ids = w.failed.map((s) => s.id).sort();
    items.push({
      ...base,
      id: `comments_not_written:${createHash("sha1").update(ids.join(",")).digest("hex").slice(0, 8)}`,
      markKeys: ids.map((id) => `comments_not_written:${id}`),
      type: "comments_not_written",
      category: categoryLabel("comments_not_written"),
      title: `Comments not written for ${plural(ids.length, "post")}`,
      body: `${joinList([...new Set(w.failed.map((s) => s.account ?? "An account"))])}. Press Try again on the Comment Strategy page`,
      href: "/comment-strategy",
    });
  }
  return items;
}

async function commentSetNotifications(): Promise<NotificationItem[]> {
  return commentSetItems(await getWaitingSets());
}

/** "Profile 34" -> "34". Empty when the target is not a numbered profile. */
function profileNum(target: string | null): string {
  return String(target ?? "").replace(/\D/g, "");
}

async function storedNotifications(
  physical: ReadonlySet<string>,
): Promise<NotificationItem[]> {
  const since = new Date(Date.now() - 7 * 86_400_000).toISOString();
  const rows = await sbRest<StoredRow[]>(
    `dashboard_notifications?select=id,at,type,severity,title,body,target,read&at=gte.${since}&order=at.desc&limit=50`,
  );
  return rows.map((r) => {
    const base = {
      id: `stored:${r.id}`,
      markKeys: [`stored:${r.id}`],
      type: r.type,
      category: categoryLabel(r.type),
      severity: (r.severity as NotificationItem["severity"]) ?? "info",
      target: r.target,
      at: r.at,
      // A retire or a proxy swap is about one account, and `target` names it,
      // so the row can say which fleet it happened on. A row whose target is
      // not a profile names nothing (PF-20).
      fleet: fleetOfEntity(r.target, physical),
      read: false,
    };

    // Only Post-Ban rows get re-worded. Everything else carries the copy it was
    // written with — running a proxy swap through retireTitle() would announce
    // it as a retirement, which is worse than no notification at all.
    if (r.type !== "retire") {
      // A generator item opens the batch that is waiting (DEV-52); its
      // target is the batch id, not a profile, so it names no fleet.
      const carousel = r.type.startsWith("carousel_");
      return {
        ...base,
        fleet: carousel ? undefined : base.fleet,
        title: r.title,
        body: r.body,
        href: carousel
          ? `/carousel-generator/batches/${r.target ?? ""}`
          : r.type === "proxy_replace"
            ? "/proxies"
            : ["auto_hold", "plan_go_live", "cadence_change"].includes(r.type) && profileNum(r.target)
              ? `/accounts/${profileNum(r.target)}`
              : "/accounts",
      };
    }

    // Rows written before 2026-09-07 stored a middot fragment list and a title
    // with an em dash. Re-word those from their parts rather than migrating the
    // table: the copy is presentation, and a rewrite would rewrite history.
    const legacy = r.body ? parseLegacyRetireBody(r.body, r.severity) : null;
    const failedOutright = r.severity === "critical";
    const needsAttention = r.severity === "warning" || failedOutright;
    return {
      ...base,
      title: r.target ? retireTitle(r.target, failedOutright) : r.title,
      body: legacy ? retireBody(legacy) : r.body,
      // A cleanup that needs a human opens the incident feed on its own row.
      // A clean one has no incident row to open — successes are deliberately
      // kept out of the feed — so it goes to the account itself rather than
      // dumping you on the unfiltered list.
      href: needsAttention
        ? `/incidents?focus=cleanup:${r.id}`
        : profileNum(r.target)
          ? `/accounts/${profileNum(r.target)}`
          : "/accounts",
    };
  });
}

const SEV_RANK: Record<NotificationItem["severity"], number> = {
  critical: 0,
  warning: 1,
  success: 2,
  info: 3,
};

/** The keys this person has already dismissed. */
async function readKeys(userEmail: string): Promise<Set<string>> {
  const rows = await sbRest<{ notification_key: string }[]>(
    `notification_reads?select=notification_key&user_email=eq.${encodeURIComponent(userEmail)}`,
  );
  return new Set(rows.map((r) => r.notification_key));
}

/**
 * Combined bell feed: stored retire completions, recomputed warmup failures and
 * the phone farm's day (PF-12), each flagged with whether THIS person has seen
 * it and which fleet it is about.
 *
 * THE BELL DOES NOT FOLLOW THE FLEET SWITCH (Garreth, 2026-09-22, settling
 * PF-20). Every other screen shows one fleet at a time; this one shows both and
 * names which on each row. A ban on a real phone is news to whoever is looking,
 * and hiding it behind a switch is how it goes unseen. So there is no fleet
 * argument here any more — the same person sees the same bell whichever side
 * they are on.
 *
 * The profiles on real phones are read once and handed to every source, so the
 * whole feed agrees on which fleet an account is in even if somebody moves one
 * while this is running.
 *
 * A failed read of the read-state is not a failed feed — the bell still shows
 * the items, just all unread. Louder than the truth beats an empty bell. A
 * failed read of the fleet list is treated the same way: an empty set reads
 * every account as Cloud, which mislabels rather than hides.
 */
async function buildFeed(): Promise<NotificationItem[]> {
  const physical = new Set(
    await getPhysicalProfiles()
      .then((r) => r.data)
      .catch(() => [] as string[]),
  );
  const [stored, warmup, todo, overdue, n8n, pipeline, robot, phones, credit, comments] = await Promise.all([
    storedNotifications(physical).catch(() => [] as NotificationItem[]),
    warmupFailNotifications(physical).catch(() => [] as NotificationItem[]),
    todoNotifications().catch(() => [] as NotificationItem[]),
    warmupOverdueNotifications().catch(() => [] as NotificationItem[]),
    n8nNotifications().catch(() => [] as NotificationItem[]),
    pipelineNotifications().catch(() => [] as NotificationItem[]),
    robotUpdateNotifications().catch(() => [] as NotificationItem[]),
    phoneRestartNotifications().catch(() => [] as NotificationItem[]),
    robotAiCreditNotifications().catch(() => [] as NotificationItem[]),
    commentSetNotifications().catch(() => [] as NotificationItem[]),
  ]);
  return [...stored, ...warmup, ...todo, ...overdue, ...n8n, ...pipeline, ...robot, ...phones, ...credit, ...comments];
}

/**
 * The feed everyone sees, read once a minute at most however many tabs are
 * polling (2026-10-09, after the database stalled with every page hanging:
 * this was read live by each open tab every minute and on every window
 * focus, a dozen reads a time, one of them the heaviest view in the
 * database). Who has read what stays per person and live, below.
 */
const getFeed = cachedFetcher(NOTIFICATIONS_TAG, TTL.supabase, buildFeed);

export async function getNotifications(userEmail: string): Promise<NotificationItem[]> {
  const [feed, seen] = await Promise.all([
    getFeed().then((r) => r.data),
    readKeys(userEmail).catch(() => new Set<string>()),
  ]);
  return (
    feed
      // Read once every key behind it has been seen. For a single-key item that
      // is the old behaviour exactly; for a grouped warmup alert it means a new
      // failing account reopens it and a recovering one does not.
      .map((i) => ({ ...i, read: i.markKeys.every((k) => seen.has(k)) }))
      .sort((a, b) => SEV_RANK[a.severity] - SEV_RANK[b.severity] || b.at.localeCompare(a.at))
  );
}

/** Upper bound on one mark-read call. "Mark all" sends the whole panel, which
 *  the feed itself caps at 50 stored rows plus a handful of warmup groups. */
const MAX_MARK_READ = 200;

/**
 * Record that this person has seen these notifications.
 *
 * Upsert rather than insert: marking an already-read item is a no-op the UI
 * can and does trigger (clicking a read row), and it should not 409.
 */
export async function markNotificationsRead(userEmail: string, keys: string[]): Promise<number> {
  const unique = [...new Set(keys.filter((k) => typeof k === "string" && k.length > 0))].slice(
    0,
    MAX_MARK_READ,
  );
  if (unique.length === 0) return 0;

  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!serviceKey) throw new Error("Supabase service key is not configured");

  const res = await fetch(
    `${process.env.SUPABASE_URL}/rest/v1/notification_reads?on_conflict=user_email,notification_key`,
    {
      method: "POST",
      headers: {
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`,
        "Content-Type": "application/json",
        Prefer: "resolution=merge-duplicates,return=minimal",
      },
      body: JSON.stringify(
        unique.map((notification_key) => ({ user_email: userEmail, notification_key })),
      ),
      cache: "no-store",
    },
  );
  if (!res.ok) throw new Error(`mark-read failed: ${res.status} ${await res.text()}`);
  return unique.length;
}

/** Insert a stored notification (used by the post-ban after() hook). */
export async function insertNotification(entry: {
  type: string;
  severity: string;
  title: string;
  body?: string;
  target?: string;
  meta?: unknown;
}): Promise<void> {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) return;
  const res = await fetch(`${process.env.SUPABASE_URL}/rest/v1/dashboard_notifications`, {
    method: "POST",
    headers: {
      apikey: key,
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
      Prefer: "return=minimal",
    },
    body: JSON.stringify({
      type: entry.type,
      severity: entry.severity,
      title: entry.title,
      body: entry.body ?? null,
      target: entry.target ?? null,
      meta: entry.meta ?? null,
    }),
    cache: "no-store",
  });
  // Same trap as auditLog(): a 4xx/5xx resolves rather than throwing, so an
  // unwritten notification was silent. It stays non-throwing -- the post-ban
  // after() hook must not fail because the bell entry did -- but it no longer
  // pretends the row landed.
  if (!res.ok) {
    console.error(
      `notification insert rejected (HTTP ${res.status}) for ${entry.type}/${entry.target ?? "-"}:`,
      await res.text().catch(() => "<no body>"),
    );
  }
}
