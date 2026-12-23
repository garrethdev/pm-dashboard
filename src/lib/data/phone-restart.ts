import { sbRest } from "@/lib/data/supabase";

/**
 * "Phone 1 needs a restart" in the bell (Czedrick, 2026-12-15).
 *
 * The robot stops a warmup with the note `phone_needs_restart` when Xcode
 * cannot put its developer disk image on the phone, so the phone's agent will
 * not start (warmup-runner, 2026-12-15). A phone in that state stayed stuck
 * for hours until someone restarted it: phone 3 from 1 to 4 December, phones
 * 1 and 3 on 14 and 15 December. Until now it only showed as one more
 * "device_lost" among the stops.
 *
 * Each item also counts the phone's cable drops in the hours before, from the
 * session recorder's plug-in log, to see whether phones falling off the hub
 * come before these stops. The recorder only runs in the robot's windows, so
 * a drop outside them is not seen. A drop that other phones share (within
 * SAME_MOMENT_SECONDS) is counted apart: that is the hub or the Air, or the
 * recorder's own check failing, which marks every phone unplugged at once
 * (recorder/phones.ts answers an empty list when idevice_id fails). A phone
 * someone restarts by hand also shows as a drop.
 *
 * Since 2026-12-23 the robot restarts such a phone itself, once a window, so
 * this mostly means that did not help. The bell therefore asks for "Diagnose a
 * phone" (warmup-runner air/) before the restart by hand.
 */

/** A stop this old no longer raises the bell: someone has dealt with it or
 *  the robot has not tried the phone since. */
export const PHONE_RESTART_LOOKBACK_HOURS = 24;
/** How far back from a stop its cable drops are counted. */
export const CABLE_DROP_LOOKBACK_HOURS = 3;
/** A phone that comes back on its cable within this long of going counts as
 *  a drop. A longer gap is the recorder stopping at the end of a window. */
export const CABLE_DROP_BACK_WITHIN_MINUTES = 15;
/** Drops of different phones this close together count as one moment. */
export const SAME_MOMENT_SECONDS = 30;

export const PHONE_NEEDS_RESTART = "phone_needs_restart";
/** Notes that mean the phone's agent never started: they do not show the
 *  phone working again. */
const AGENT_NEVER_STARTED = new Set([PHONE_NEEDS_RESTART, "phone_not_connected", "device_lost"]);

export interface RestartReport {
  id: string;
  deviceId: string;
  startedAt: string;
  outcome: string;
  note: string | null;
}

export interface PlugEvent {
  deviceId: string;
  pluggedInAt: string;
  unpluggedAt: string | null;
}

export interface PhoneNeedingRestart {
  deviceId: string;
  name: string;
  /** The first stop of this run of stops: when the phone got stuck. */
  since: string;
  sinceReportId: string;
  /** The latest stop. */
  lastAt: string;
  stops: number;
  /** When the phone dropped off its cable in the hours before the first stop
   *  and since, oldest first. */
  cableDrops: CableDrop[];
}

/** "Iphone 1" -> "Phone 1"; any other name as it is. */
export function phoneName(name: string | null | undefined, deviceId: string): string {
  const n = name?.trim();
  if (!n) return `Phone ${deviceId}`;
  const m = /^iphone\s*(\d+)$/i.exec(n);
  return m ? `Phone ${m[1]}` : n;
}

export interface CableDrop {
  at: string;
  /** Another phone dropped at the same moment. */
  withOthers: boolean;
}

/** The moments one phone went off its cable and came back within
 *  CABLE_DROP_BACK_WITHIN_MINUTES. */
function dropsOf(events: PlugEvent[], deviceId: string): string[] {
  const own = events
    .filter((e) => e.deviceId === deviceId)
    .sort((a, b) => Date.parse(a.pluggedInAt) - Date.parse(b.pluggedInAt));
  const drops: string[] = [];
  for (let i = 0; i < own.length - 1; i++) {
    const out = own[i]!.unpluggedAt;
    if (!out) continue;
    const back = Date.parse(own[i + 1]!.pluggedInAt) - Date.parse(out);
    if (back >= 0 && back <= CABLE_DROP_BACK_WITHIN_MINUTES * 60_000) drops.push(out);
  }
  return drops;
}

/** A phone's cable drops, each marked when another phone dropped within
 *  SAME_MOMENT_SECONDS of it. `events` should hold every phone's events. */
export function cableDrops(events: PlugEvent[], deviceId: string): CableDrop[] {
  const others = [...new Set(events.map((e) => e.deviceId))]
    .filter((id) => id !== deviceId)
    .flatMap((id) => dropsOf(events, id).map((at) => Date.parse(at)));
  return dropsOf(events, deviceId).map((at) => ({
    at,
    withOthers: others.some((t) => Math.abs(t - Date.parse(at)) <= SAME_MOMENT_SECONDS * 1000),
  }));
}

/**
 * The phones that need a restart: a `phone_needs_restart` stop in the last
 * PHONE_RESTART_LOOKBACK_HOURS and nothing since that shows the phone's agent
 * running again (a finished warmup, or a stop that got as far as the app).
 */
export function phonesNeedingRestart(
  reports: RestartReport[],
  plugs: PlugEvent[],
  names: Record<string, string | null>,
  now: Date = new Date(),
): PhoneNeedingRestart[] {
  const from = now.getTime() - PHONE_RESTART_LOOKBACK_HOURS * 3_600_000;
  const byDevice = new Map<string, RestartReport[]>();
  for (const r of reports) (byDevice.get(r.deviceId) ?? byDevice.set(r.deviceId, []).get(r.deviceId)!).push(r);

  const out: PhoneNeedingRestart[] = [];
  for (const [deviceId, list] of byDevice) {
    const sorted = [...list].sort((a, b) => Date.parse(a.startedAt) - Date.parse(b.startedAt));
    // The run of stops since the phone last showed its agent running.
    let run: RestartReport[] = [];
    for (const r of sorted) {
      const worked = r.outcome === "finished" || !AGENT_NEVER_STARTED.has(r.note ?? "");
      if (worked) run = [];
      else run.push(r);
    }
    const restarts = run.filter((r) => r.note === PHONE_NEEDS_RESTART);
    const last = restarts.at(-1);
    if (!last || Date.parse(last.startedAt) < from) continue;
    const first = restarts[0]!;
    const dropsFrom = Date.parse(first.startedAt) - CABLE_DROP_LOOKBACK_HOURS * 3_600_000;
    out.push({
      deviceId,
      name: phoneName(names[deviceId], deviceId),
      since: first.startedAt,
      sinceReportId: first.id,
      lastAt: last.startedAt,
      stops: restarts.length,
      cableDrops: cableDrops(plugs, deviceId).filter((d) => Date.parse(d.at) >= dropsFrom),
    });
  }
  return out.sort((a, b) => a.name.localeCompare(b.name, "en", { numeric: true }));
}

/** "Dec 15, 1:04 am" in New York. */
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

/** "1:04 am" in New York. */
function etTime(iso: string): string {
  return etWhen(iso).replace(/^[A-Z][a-z]{2} \d+, /, "");
}

/** The bell's words for one phone. */
export function phoneRestartText(p: PhoneNeedingRestart): { title: string; body: string } {
  const stops = p.stops === 1 ? "1 stop" : `${p.stops} stops`;
  const alone = p.cableDrops.filter((d) => !d.withOthers);
  const shared = p.cableDrops.length - alone.length;
  const drops =
    p.cableDrops.length === 0
      ? "No cable drops seen in the 3 hours before or since."
      : `Cable drops in the 3 hours before and since: ${alone.length} on this phone alone` +
        (alone.length ? ` (${alone.map((d) => etTime(d.at)).join(", ")} ET)` : "") +
        (shared ? `, ${shared} with other phones at the same moment` : "") +
        ".";
  return {
    title: `${p.name} needs a restart`,
    body:
      `The robot can't start it (since ${etWhen(p.since)} ET, ${stops}). ` +
      // Diagnosed first: a restart wipes the signs of why it got stuck.
      `First, on the Air's Desktop, double-click Diagnose a phone and send Czedrick the file it makes. ` +
      `Then restart the phone and unlock it; if it still fails, restart the Air. ${drops}`,
  };
}

interface ReportRow {
  id: number;
  device_id: number | string;
  started_at: string;
  outcome: string;
  note: string | null;
}

interface PlugRow {
  device_id: number | string;
  plugged_in_at: string;
  unplugged_at: string | null;
}

/** Reads the last day's reports, plug-in events and phone names. */
export async function getPhonesNeedingRestart(now: Date = new Date()): Promise<PhoneNeedingRestart[]> {
  // Reports from a little before the lookback, so a run of stops that began
  // earlier is still seen whole; plug events from the drop lookback before that.
  const reportsFrom = new Date(now.getTime() - (PHONE_RESTART_LOOKBACK_HOURS + 24) * 3_600_000).toISOString();
  const plugsFrom = new Date(
    now.getTime() - (PHONE_RESTART_LOOKBACK_HOURS + 24 + CABLE_DROP_LOOKBACK_HOURS) * 3_600_000,
  ).toISOString();
  const restarts = await sbRest<{ device_id: number | string }[]>(
    `warmup_reports?select=device_id&note=eq.${PHONE_NEEDS_RESTART}&started_at=gte.${encodeURIComponent(
      new Date(now.getTime() - PHONE_RESTART_LOOKBACK_HOURS * 3_600_000).toISOString(),
    )}`,
  );
  if (restarts.length === 0) return [];
  const devices = [...new Set(restarts.map((r) => String(r.device_id)))];
  const inList = `(${devices.join(",")})`;
  const [reports, plugs, phones] = await Promise.all([
    sbRest<ReportRow[]>(
      `warmup_reports?select=id,device_id,started_at,outcome,note&device_id=in.${inList}&started_at=gte.${encodeURIComponent(reportsFrom)}&order=started_at.asc`,
    ),
    sbRest<PlugRow[]>(
      // Every phone's, to tell a drop of this phone alone from one they share.
      `phone_plug_events?select=device_id,plugged_in_at,unplugged_at&plugged_in_at=gte.${encodeURIComponent(plugsFrom)}`,
    ),
    sbRest<{ id: number | string; name: string | null }[]>(`devices?select=id,name&id=in.${inList}`),
  ]);
  return phonesNeedingRestart(
    reports.map((r) => ({
      id: String(r.id),
      deviceId: String(r.device_id),
      startedAt: r.started_at,
      outcome: r.outcome,
      note: r.note,
    })),
    plugs.map((p) => ({ deviceId: String(p.device_id), pluggedInAt: p.plugged_in_at, unpluggedAt: p.unplugged_at })),
    Object.fromEntries(phones.map((p) => [String(p.id), p.name])),
    now,
  );
}

/** One bell key per phone and run of stops: dismissing it holds while the
 *  phone stays stuck, and the next time it gets stuck is a new item. */
export function phoneRestartKey(p: PhoneNeedingRestart): string {
  return `phone_restart:${p.deviceId}:${p.sinceReportId}`;
}
