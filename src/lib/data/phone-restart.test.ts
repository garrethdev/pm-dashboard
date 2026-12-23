import { describe, expect, it } from "vitest";
import {
  cableDrops,
  phoneName,
  phoneRestartKey,
  phoneRestartText,
  phonesNeedingRestart,
  type PlugEvent,
  type RestartReport,
} from "@/lib/data/phone-restart";
import { phoneRestartItem } from "@/lib/data/notifications";
import { stopKind } from "@/lib/data/warmup-overview-rules";

const NOW = new Date("2026-12-15T07:00:00Z");

function report(id: string, deviceId: string, startedAt: string, outcome: string, note: string | null): RestartReport {
  return { id, deviceId, startedAt, outcome, note };
}

const NAMES = { "25": "Iphone 1", "27": "Iphone 3", "28": "iPhone 4" };

describe("phones that need a restart (Czedrick, 2026-12-15)", () => {
  it("a phone_needs_restart stop with nothing working since: in the list, from its first stop", () => {
    const phones = phonesNeedingRestart(
      [
        report("1047", "25", "2026-12-14T18:47:00Z", "finished", null),
        report("1053", "25", "2026-12-15T06:04:00Z", "stopped", "phone_needs_restart"),
        report("1055", "25", "2026-12-15T06:29:00Z", "stopped", "phone_needs_restart"),
      ],
      [],
      NAMES,
      NOW,
    );
    expect(phones).toHaveLength(1);
    expect(phones[0]).toMatchObject({
      deviceId: "25",
      name: "Phone 1",
      since: "2026-12-15T06:04:00Z",
      sinceReportId: "1053",
      lastAt: "2026-12-15T06:29:00Z",
      stops: 2,
    });
  });

  it("a finished warmup, or a stop that got as far as the app, after it: the phone works again", () => {
    const phones = phonesNeedingRestart(
      [
        report("1", "25", "2026-12-15T05:00:00Z", "stopped", "phone_needs_restart"),
        report("2", "25", "2026-12-15T06:00:00Z", "finished", null),
        report("3", "27", "2026-12-15T05:00:00Z", "stopped", "phone_needs_restart"),
        report("4", "27", "2026-12-15T06:00:00Z", "stopped", "logged_out"),
      ],
      [],
      NAMES,
      NOW,
    );
    expect(phones).toEqual([]);
  });

  it("other stops where the agent never started stay part of the same run", () => {
    const phones = phonesNeedingRestart(
      [
        report("1", "27", "2026-12-15T05:00:00Z", "stopped", "phone_needs_restart"),
        report("2", "27", "2026-12-15T05:30:00Z", "stopped", "phone_not_connected"),
        report("3", "27", "2026-12-15T06:26:00Z", "stopped", "phone_needs_restart"),
      ],
      [],
      NAMES,
      NOW,
    );
    expect(phones[0]).toMatchObject({ name: "Phone 3", sinceReportId: "1", stops: 2 });
  });

  it("a stop older than a day: not in the bell any more", () => {
    expect(
      phonesNeedingRestart([report("1", "25", "2026-12-13T05:00:00Z", "stopped", "phone_needs_restart")], [], NAMES, NOW),
    ).toEqual([]);
  });

  it("only device_lost stops (robots before 15 December): nothing", () => {
    expect(phonesNeedingRestart([report("1", "25", "2026-12-15T05:00:00Z", "stopped", "device_lost")], [], NAMES, NOW)).toEqual([]);
  });
});

describe("cable drops", () => {
  const plugs: PlugEvent[] = [
    // Phone 1 on 15 December: off and back within minutes, twice.
    { deviceId: "25", pluggedInAt: "2026-12-15T05:52:00Z", unpluggedAt: "2026-12-15T05:52:30Z" },
    { deviceId: "25", pluggedInAt: "2026-12-15T05:52:40Z", unpluggedAt: "2026-12-15T05:54:00Z" },
    { deviceId: "25", pluggedInAt: "2026-12-15T05:55:00Z", unpluggedAt: "2026-12-15T06:12:00Z" },
    { deviceId: "25", pluggedInAt: "2026-12-15T06:12:10Z", unpluggedAt: null },
    // The recorder stopping at the end of a window: back hours later, not a drop.
    { deviceId: "27", pluggedInAt: "2026-12-14T16:14:00Z", unpluggedAt: "2026-12-14T20:28:00Z" },
    { deviceId: "27", pluggedInAt: "2026-12-15T05:53:00Z", unpluggedAt: null },
  ];

  it("counts a phone that went and came back within 15 minutes, not the end of a window", () => {
    expect(cableDrops(plugs, "25").map((d) => d.at)).toEqual(["2026-12-15T05:52:30Z", "2026-12-15T05:54:00Z", "2026-12-15T06:12:00Z"]);
    expect(cableDrops(plugs, "27")).toEqual([]);
  });

  it("marks a drop another phone shared within 30 seconds: the hub, the Air, or the check failing", () => {
    const both: PlugEvent[] = [
      ...plugs,
      { deviceId: "27", pluggedInAt: "2026-12-15T06:00:00Z", unpluggedAt: "2026-12-15T06:12:06Z" },
      { deviceId: "27", pluggedInAt: "2026-12-15T06:12:20Z", unpluggedAt: null },
    ];
    expect(cableDrops(both, "25")).toEqual([
      { at: "2026-12-15T05:52:30Z", withOthers: false },
      { at: "2026-12-15T05:54:00Z", withOthers: false },
      { at: "2026-12-15T06:12:00Z", withOthers: true },
    ]);
  });

  it("puts the drops from 3 hours before the first stop onwards on the phone", () => {
    const [p] = phonesNeedingRestart(
      [report("1053", "25", "2026-12-15T06:04:00Z", "stopped", "phone_needs_restart")],
      [{ deviceId: "25", pluggedInAt: "2026-12-14T23:00:00Z", unpluggedAt: "2026-12-14T23:30:00Z" }, { deviceId: "25", pluggedInAt: "2026-12-14T23:31:00Z", unpluggedAt: "2026-12-15T05:52:00Z" }, ...plugs],
      NAMES,
      NOW,
    );
    // 23:30 is a drop, but more than 3 hours before the stop at 06:04.
    expect(p!.cableDrops.map((d) => d.at)).toEqual(["2026-12-15T05:52:00Z", "2026-12-15T05:52:30Z", "2026-12-15T05:54:00Z", "2026-12-15T06:12:00Z"]);
  });
});

describe("the bell item", () => {
  const phone = {
    deviceId: "25",
    name: "Phone 1",
    since: "2026-12-15T06:04:00Z",
    sinceReportId: "1053",
    lastAt: "2026-12-15T06:29:00Z",
    stops: 2,
    cableDrops: [
      { at: "2026-12-15T05:54:00Z", withOthers: false },
      { at: "2026-12-15T06:12:00Z", withOthers: true },
    ],
  };

  it("says which phone, since when, what to do, and the cable drops", () => {
    const { title, body } = phoneRestartText(phone);
    expect(title).toBe("Phone 1 needs a restart");
    expect(body).toContain("since Dec 15, 1:04 am ET, 2 stops");
    expect(body).toContain("double-click Diagnose a phone and send Czedrick the file it makes. Then restart the phone and unlock it; if it still fails, restart the Air.");
    expect(body.indexOf("Diagnose a phone")).toBeLessThan(body.indexOf("restart the phone"));
    expect(body).toContain("Cable drops in the 3 hours before and since: 1 on this phone alone (12:54 am ET), 1 with other phones at the same moment.");
    expect(phoneRestartText({ ...phone, cableDrops: [] }).body).toContain("No cable drops seen");
  });

  it("is red, under Robot, opens the Warmups page, and is keyed per phone and run of stops", () => {
    const item = phoneRestartItem(phone);
    expect(item).toMatchObject({ severity: "critical", category: "Robot", href: "/warmups", fleet: "physical", type: "phone_restart" });
    expect(item.markKeys).toEqual([phoneRestartKey(phone)]);
    expect(phoneRestartKey(phone)).toBe("phone_restart:25:1053");
  });

  it("phone names: 'Iphone 1' reads Phone 1; no name, the id", () => {
    expect(phoneName("Iphone 1", "25")).toBe("Phone 1");
    expect(phoneName("iPhone 4", "28")).toBe("Phone 4");
    expect(phoneName(null, "30")).toBe("Phone 30");
  });

  it("the Warmups page counts the stop as the phone's, out of the robot's finish rate", () => {
    expect(stopKind("phone_needs_restart")).toBe("phone");
  });
});
