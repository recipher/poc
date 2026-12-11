/* eslint-disable react-refresh/only-export-components -- PROTOTYPE, throwaway */
/**
 * PROTOTYPE (#541), throwaway: what the calendar variants share. Each day's
 * Milestones (a replacing Draft's changed ones with a ghost on the Live
 * date) and each day's Holidays, Party by Party.
 */
import { Flag } from "@poc/ui/components/flag";
import { cn } from "@poc/ui/lib/utils";

import {
  type Cell,
  type MilestoneDef,
  type Party,
  type PartyKey,
  type PayGroup,
  type Row,
  fmt,
  iso,
  statusText,
} from "./data";

export interface CalendarProps {
  payGroup: PayGroup;
  /** The Drafts chosen for approval: an unchosen one is drawn faded. */
  chosen: Set<string>;
  /** Open a Pay period in the grid. */
  onPeriod: (key: string) => void;
}

export interface DayEvent {
  row: Row;
  milestone: MilestoneDef;
  cell: Cell;
  /** Where a replacing Draft's changed Milestone sits today, Live. */
  ghost?: boolean;
}

export type Tone = "live" | "draft" | "outOfDate";

export function tone({ status }: Row): Tone {
  if ("outOfDate" in status && status.outOfDate) return "outOfDate";
  return status.kind === "live" ? "live" : "draft";
}

export const toneClasses: Record<
  Tone,
  { stripe: string; chip: string; dot: string }
> = {
  live: {
    stripe: "bg-emerald-500",
    chip: "border-emerald-500 bg-emerald-50 text-emerald-900",
    dot: "bg-emerald-500",
  },
  draft: {
    stripe: "bg-amber-400",
    chip: "border-dashed border-amber-500 bg-amber-50 text-amber-900",
    dot: "bg-amber-400",
  },
  outOfDate: {
    stripe: "bg-red-500",
    chip: "border-dashed border-red-500 bg-red-50 text-red-900",
    dot: "bg-red-500",
  },
};

/** Every Schedule's Milestones, by day. */
export function eventsByDay(payGroup: PayGroup) {
  const days = new Map<string, DayEvent[]>();
  const add = (date: Date, event: DayEvent) => {
    const key = iso(date);
    days.set(key, [...(days.get(key) ?? []), event]);
  };
  for (const row of payGroup.rows) {
    if (row.status.kind === "none") continue;
    row.cells.forEach((cell, i) => {
      const milestone = payGroup.milestones[i]!;
      add(cell.date, { row, milestone, cell });
      if (cell.liveDate)
        add(cell.liveDate, { row, milestone, cell, ghost: true });
    });
  }
  return days;
}

export interface DayHoliday {
  name: string;
  parties: Party[];
}

/** The day's Holidays, each with the Parties it's kept by. */
export function holidaysOn(parties: Party[], date: Date): DayHoliday[] {
  const byName = new Map<string, Party[]>();
  for (const party of parties) {
    const name = party.holidays[iso(date)];
    if (name) byName.set(name, [...(byName.get(name) ?? []), party]);
  }
  return [...byName].map(([name, parties]) => ({ name, parties }));
}

export const weekend = (date: Date) =>
  date.getUTCDay() === 0 || date.getUTCDay() === 6;

/** The Parties a day isn't a working day for. */
export function offFor(parties: Party[], date: Date): PartyKey[] {
  if (weekend(date)) return parties.map(({ key }) => key);
  return parties.filter((p) => p.holidays[iso(date)]).map(({ key }) => key);
}

export function PartyDots({ parties }: { parties: Party[] }) {
  return (
    <span className="inline-flex gap-0.5 align-middle">
      {parties.map((p) => (
        <span
          key={p.key}
          title={`${p.role}, ${p.place}`}
          className={cn("inline-block size-1.5 rounded-full", p.dot)}
        />
      ))}
    </span>
  );
}

/**
 * The Pay group's Parties, each toggled on or off: a Party off hides its
 * Holidays.
 */
export function PartyToggles({
  parties,
  shown,
  onToggle,
}: {
  parties: Party[];
  shown: Set<PartyKey>;
  onToggle: (key: PartyKey) => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2 text-xs">
      <span className="text-muted-foreground">Holidays of:</span>
      {parties.map((p) => (
        <button
          key={p.key}
          type="button"
          aria-pressed={shown.has(p.key)}
          onClick={() => onToggle(p.key)}
          className={cn(
            "flex items-center gap-1.5 rounded-full border px-2 py-0.5",
            shown.has(p.key) ? p.soft : "opacity-50",
          )}
        >
          <span className={cn("size-2 rounded-full", p.dot)} />
          <Flag country={p.country} className="h-2.5 w-3.5" />
          <span className="font-medium">{p.role}</span>
          <span className="text-muted-foreground">
            {p.name}, {p.place}
          </span>
        </button>
      ))}
    </div>
  );
}

/** What a Milestone on a day says when hovered. */
export function EventDetail({ event }: { event: DayEvent }) {
  const { row, milestone, cell, ghost } = event;
  return (
    <span className="flex flex-col gap-0.5">
      <span className="font-medium">
        {milestone.name} · {row.label}
      </span>
      <span>
        {ghost
          ? `Live, moving to ${fmt(cell.date)} if approved`
          : statusText(row.status)}
      </span>
      {!ghost && cell.liveDate && <span>Live: {fmt(cell.liveDate)}</span>}
      {!ghost && cell.movedFor && (
        <span>
          Moved from {fmt(cell.gapAlone)} ({cell.movedFor})
        </span>
      )}
      <span className="opacity-70">Parties: {milestone.parties}</span>
    </span>
  );
}

export function StatusKey() {
  return (
    <p className="flex flex-wrap items-center gap-4 text-xs text-muted-foreground">
      {(
        [
          ["live", "Live"],
          ["draft", "Draft"],
          ["outOfDate", "Out of date"],
        ] as const
      ).map(([t, label]) => (
        <span key={t} className="flex items-center gap-1">
          <span
            className={cn(
              "inline-block h-3 w-4 rounded-sm border",
              toneClasses[t].chip,
            )}
          />
          {label}
        </span>
      ))}
      <span className="flex items-center gap-1">
        <span className="inline-block h-3 w-4 rounded-sm border border-dashed border-muted-foreground/50 line-through" />
        Live date a Draft moves
      </span>
      <span className="flex items-center gap-1">
        <span className="inline-block size-1.5 rounded-full bg-sky-500" />
        moved off a non-working day
      </span>
    </p>
  );
}
