"use client";

import { useMemo, useState } from "react";
import { CalendarRange, Sparkles, Users } from "@/components/ui/icons";
import { EmptyState } from "@/components/ui/empty-state";
import { DashCard } from "@/components/ui/card";
import { Dropdown } from "@/components/ui/dropdown";
import { Stepper } from "@/components/ui/stepper";
import { StatusPill } from "@/components/ui/pill";
import { Tooltip } from "@/components/ui/tooltip";
import {
  INVENTORY_RANGES,
  type InventoryRangeKey,
  type ProductionOrderRow,
} from "@/lib/data/inventory";
import type { StoryInventory } from "@/lib/data/story-highlights";
import { newAccountPosts, newTypeDetail, shareByDemand, toProduce } from "@/lib/data/production-order-rules";
import { cn } from "@/lib/utils";

/** v_scheduler_production_order.status carries its own vocabulary — map it
 *  onto our pill tones rather than re-deriving urgency from days_cover. */
const ORDER_TONE: Record<string, "gray" | "danger" | "warn" | "ok" | "neutral"> = {
  EMPTY: "gray",
  CRITICAL: "danger",
  low: "warn",
  ok: "ok",
};

/**
 * Simplified on 2026-11-26 (Garreth): only content type, status, ready, to do
 * and Generate remain. Days of cover, quarantined and demand per week went as
 * detail nobody acted on, and the character column went because only
 * Character 6 posts.
 *
 * Two dropdowns at the top right, both working in the browser on rows already
 * loaded: Character (ready for when another character comes back) and Buffer.
 * "To do" is what to make to hold the chosen buffer: 7 days, 14 days (the
 * default) or 1 month. It is the column to act on, so it stands out: a light
 * band, a bolder header and larger numbers, red when there is something to
 * make. The band is rounded at both ends with the same space above the header
 * as below the last number, so every header carries that top padding to stay
 * on one line. Status, Ready, To do and Generate are one fixed width each
 * (Garreth: "make the space on these 4 columns equal"); Content type takes
 * the rest, and a narrow screen scrolls sideways instead of squeezing them.
 * The To do header and numbers are centred in their band.
 *
 * The Buffer menu also takes the new accounts planned (Garreth, 2026-12-02).
 * Their posts are counted as our newest accounts post (see newAccountPosts)
 * and shared between their character's lanes by usual demand. They belong to
 * the character picked in the Character menu, or the only one there is; with
 * several characters and "All characters" there is no one to give them to, so
 * the counter is off.
 */

/** "Character 6" shown as "Char 6", as everywhere else on the page. */
const short = (c: string) => c.replace("Character ", "Char ");

/** The scheduler's own ranking, worst cover first. */
export function ProductionOrderCard({
  rows,
  story,
  fetchedAt,
}: {
  rows: ProductionOrderRow[];
  /** Story/Highlight (Character 6): its own line under the table, never in
   *  the regular rows. Absent on the Cloud fleet. */
  story?: StoryInventory;
  fetchedAt?: string;
}) {
  const [char, setChar] = useState("all");
  const [buffer, setBuffer] = useState<InventoryRangeKey>("14d");
  const characters = useMemo(() => [...new Set(rows.map((r) => r.character))].sort(), [rows]);
  const shown = char === "all" ? rows : rows.filter((r) => r.character === char);
  const [newAccounts, setNewAccounts] = useState(0);
  const bufferEntry = INVENTORY_RANGES.find((r) => r.key === buffer) ?? INVENTORY_RANGES[1];
  const newFor = char !== "all" ? char : characters.length === 1 ? characters[0] : null;
  const extra = useMemo(() => {
    if (!newFor || newAccounts === 0) return new Map<ProductionOrderRow, number>();
    const lanes = rows.filter((r) => r.character === newFor);
    return shareByDemand(lanes, newAccountPosts(newAccounts, bufferEntry.days));
  }, [rows, newFor, newAccounts, bufferEntry.days]);
  const planned = newFor ? newAccounts : 0;

  return (
    <DashCard
      title="What to make next"
      fetchedAt={fetchedAt}
      actions={
        <>
          <OptionMenu
            icon={<Users className="size-3.5" />}
            value={char}
            onChange={setChar}
            options={[
              { value: "all", label: "All characters" },
              ...characters.map((c) => ({ value: c, label: short(c) })),
            ]}
          />
          <BufferMenu
            buffer={buffer}
            onBuffer={setBuffer}
            newAccounts={planned}
            onNewAccounts={setNewAccounts}
            canAddAccounts={newFor !== null}
          />
        </>
      }
    >
      <div className="overflow-x-auto">
        <table
          hidden={shown.length === 0}
          className="w-full min-w-[720px] table-fixed text-left text-sm [&_td]:px-3 [&_th]:px-3 [&_td:first-child]:pl-0 [&_th:first-child]:pl-0 [&_td:last-child]:pr-0 [&_th:last-child]:pr-0"
        >
          <thead>
            <tr className="text-left text-xs text-text-muted">
              <th className="pt-2.5 pb-2 font-medium whitespace-nowrap">Content type</th>
              <th className="w-32 pt-2.5 pb-2 font-medium whitespace-nowrap">Status</th>
              <th className="w-32 pt-2.5 pb-2 font-medium whitespace-nowrap">Ready</th>
              <th className="w-32 rounded-t-lg bg-card-raised text-center pt-2.5 pb-2 font-semibold whitespace-nowrap text-text-primary">
                To do
              </th>
              <th className="w-32 pt-2.5 pb-2 font-medium whitespace-nowrap">Generate</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((o, i) => {
              const todo = toProduce(o, bufferEntry.days, extra.get(o) ?? 0);
              return (
                <tr key={`${o.character}-${o.contentType}`} className="border-t border-border">
                  <td className="py-2.5 font-mono text-xs text-text-muted whitespace-nowrap">
                    {o.contentType}
                    {/* In its priority week the scheduler gives it to every
                        account first, so its demand jumps; this says why. */}
                    {o.isNew && (
                      <Tooltip label={newTypeDetail(o.priorityUntil)} side="right" className="ml-2 font-sans">
                        <StatusPill tone="info" className="cursor-default font-sans">
                          New
                        </StatusPill>
                      </Tooltip>
                    )}
                  </td>
                  <td className="py-2.5">
                    <StatusPill tone={ORDER_TONE[o.status] ?? "neutral"}>
                      {o.status.toLowerCase()}
                    </StatusPill>
                  </td>
                  <td className="py-2.5 tnum">{o.usablePool}</td>
                  {/* Red only when there is actually something to make; a red
                      "0" would read as an alarm for a healthy lane. */}
                  <td
                    className={cn(
                      "bg-card-raised py-2.5 text-center text-base font-semibold tnum",
                      // The band's bottom matches its rounded top.
                      i === shown.length - 1 && "rounded-b-lg",
                      todo > 0 ? "text-pill-red" : "text-text-muted",
                    )}
                  >
                    {todo}
                  </td>
                  <td className="py-2.5">
                    <GenerateButton contentType={o.contentType} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {story && (char === "all" || char === "Character 6") && (
        <StoryLine story={story} days={bufferEntry.days} />
      )}
      {shown.length === 0 && (
        <EmptyState icon={Sparkles}>
          {rows.length === 0 ? "Nothing to make yet" : "Nothing to make for this character"}
        </EmptyState>
      )}
    </DashCard>
  );
}

/**
 * Story/Highlight's line (Character 6, 2026-12-04): a table of its own under
 * the regular one, in the same columns, so it reads alongside them without
 * being one of them. Demand is the story accounts times three a week; Ready is
 * the approved, cleaned stock nobody has been given yet. Stories are optional,
 * so running out stops them rather than missing a post.
 */
function StoryLine({ story, days }: { story: StoryInventory; days: number }) {
  const todo = toProduce(
    { weeklyDemand: story.weeklyDemand, normalWeeklyDemand: story.weeklyDemand, currentRateDays: null, usablePool: story.stock },
    days,
  );
  return (
    <div className="mt-4 overflow-x-auto border-t border-border pt-2">
      <table className="w-full min-w-[720px] table-fixed text-left text-sm [&_td]:px-3 [&_td:first-child]:pl-0 [&_td:last-child]:pr-0">
        <tbody>
          <tr>
            <td className="py-2.5 text-xs font-medium whitespace-nowrap text-text-muted">Story/Highlight</td>
            <td className="w-32 py-2.5">
              <StatusPill tone={ORDER_TONE[story.status] ?? "neutral"}>{story.status.toLowerCase()}</StatusPill>
            </td>
            <td className="w-32 py-2.5 tnum">{story.stock}</td>
            <td
              className={cn(
                "w-32 rounded-lg bg-card-raised py-2.5 text-center text-base font-semibold tnum",
                todo > 0 ? "text-pill-red" : "text-text-muted",
              )}
            >
              {todo}
            </td>
            <td className="w-32 py-2.5">
              <GenerateButton contentType="story_highlight" />
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}

/**
 * The way into producing a lane, from the row that says how much of it is
 * needed. The generator itself is v2 — the sidebar carries the same promise —
 * so this is a placeholder, not a control: a span rather than a button, so it
 * is not focusable and cannot be clicked into a page that does not exist.
 *
 * The tooltip sits to the left because this table scrolls horizontally, which
 * makes it clip anything placed above a row.
 */
function GenerateButton({ contentType }: { contentType: string }) {
  return (
    <Tooltip label="Coming soon" side="left">
      <span className="inline-flex cursor-default items-center gap-1.5 rounded-full border border-border bg-card-raised px-2.5 py-1 text-xs font-medium whitespace-nowrap text-text-muted select-none">
        <Sparkles className="size-3 shrink-0" />
        Generate
        {/* The tooltip is presentational; assistive tech gets the same fact. */}
        <span className="sr-only">{contentType} coming soon</span>
      </span>
    </Tooltip>
  );
}

/**
 * Buffer: how many days of posts to hold, and how many new accounts are
 * planned. The button names both once there are new accounts.
 */
function BufferMenu({
  buffer,
  onBuffer,
  newAccounts,
  onNewAccounts,
  canAddAccounts,
}: {
  buffer: InventoryRangeKey;
  onBuffer: (v: InventoryRangeKey) => void;
  newAccounts: number;
  onNewAccounts: (v: number) => void;
  canAddAccounts: boolean;
}) {
  const days = INVENTORY_RANGES.find((r) => r.key === buffer)?.label ?? buffer;
  const label =
    newAccounts > 0
      ? `Buffer: ${days} + ${newAccounts} new account${newAccounts === 1 ? "" : "s"}`
      : `Buffer: ${days}`;
  return (
    <Dropdown align="right" label={label} icon={<CalendarRange className="size-3.5" />}>
      {() => (
        <div className="flex flex-col gap-3 p-1">
          <div className="flex flex-col">
            {INVENTORY_RANGES.map((r) => (
              <button
                key={r.key}
                type="button"
                onClick={() => onBuffer(r.key)}
                className={cn(
                  "rounded-lg px-3 py-1.5 text-left text-xs font-medium whitespace-nowrap transition-colors hover:bg-card-raised",
                  r.key === buffer ? "text-accent" : "text-text-muted",
                )}
              >
                {r.label}
              </button>
            ))}
          </div>
          <div className={cn("border-t border-border px-2 pt-3", !canAddAccounts && "pointer-events-none opacity-40")}>
            <Stepper
              label="New accounts"
              value={newAccounts}
              onChange={onNewAccounts}
              min={0}
              max={canAddAccounts ? 20 : 0}
            />
          </div>
        </div>
      )}
    </Dropdown>
  );
}

/** A small pick-one menu: the button shows the current choice. */
function OptionMenu({
  icon,
  value,
  onChange,
  options,
  prefix = "",
}: {
  icon: React.ReactNode;
  value: string;
  onChange: (value: string) => void;
  options: { value: string; label: string }[];
  prefix?: string;
}) {
  const current = options.find((o) => o.value === value)?.label ?? value;
  return (
    <Dropdown align="right" label={`${prefix}${current}`} icon={icon}>
      {(close) => (
        <div className="flex flex-col p-1">
          {options.map((o) => (
            <button
              key={o.value}
              type="button"
              onClick={() => {
                onChange(o.value);
                close();
              }}
              className={cn(
                "rounded-lg px-3 py-1.5 text-left text-xs font-medium whitespace-nowrap transition-colors hover:bg-card-raised",
                o.value === value ? "text-accent" : "text-text-muted",
              )}
            >
              {o.label}
            </button>
          ))}
        </div>
      )}
    </Dropdown>
  );
}
