/**
 * PROTOTYPE, throwaway: "How a Balance shows leave earned so far against
 * the full-year forecast" (wayfinder map "Accrual in Time").
 *
 * Three variants of a Balance card on Accrual, on My time off, switchable
 * with `?variant=A|B|C`, and `?approver=1` for what an Approver sees on a
 * Worker's page in Team. The figures are made up for the map's three test
 * cases, today 15 Jun 2026; none of it reads the database. Not for main.
 */
import { cn } from "@poc/ui/lib/utils";
import { useEffect } from "react";
import { useSearchParams } from "react-router";

import { shortDayText } from "../lib/days";
import { typeColour } from "../lib/type-colours";

const today = "2026-06-15";

interface Chunk {
  first: string;
  last: string;
  days: number;
  state: "taken" | "booked" | "awaiting";
}

interface Case {
  title: string;
  note: string;
  typeName: string;
  colour: number;
  yearStart: string;
  yearEnd: string;
  /** The full-year Entitlement, as today's Balance has it. */
  entitlement: number;
  /** Carried over, the Worker's whole when it comes. */
  carried: number;
  /** What's earned by a day (inclusive), before Time off. */
  earnedBy: (day: string) => number;
  /** When the next share lands, and how much, after today. */
  next?: { day: string; amount: number; label: string };
  timeOff: Chunk[];
}

// --- earning ---------------------------------------------------------

const iso = (date: Date) => date.toISOString().slice(0, 10);
const day = (text: string) => new Date(`${text}T00:00:00Z`);
const addDays = (text: string, n: number) => {
  const date = day(text);
  date.setUTCDate(date.getUTCDate() + n);
  return iso(date);
};

/** The months of a Leave year: each its first and last day. */
function monthsOf(yearStart: string) {
  const months: { first: string; last: string; length: number }[] = [];
  let first = yearStart;
  for (let index = 0; index < 12; index++) {
    const next = day(first);
    next.setUTCMonth(next.getUTCMonth() + 1);
    const last = addDays(iso(next), -1);
    const length = Math.round((+day(last) - +day(first)) / 864e5) + 1;
    months.push({ first, last, length });
    first = iso(next);
  }
  return months;
}

/**
 * A monthly Accrual: a twelfth of the Allowance at the end of each month,
 * a part month cut down by calendar days employed (ADR 0097).
 */
function monthly(yearStart: string, allowance: number, startDate?: string) {
  const months = monthsOf(yearStart);
  const share = (month: (typeof months)[number]) => {
    if (!startDate || startDate <= month.first) return allowance / 12;
    if (startDate > month.last) return 0;
    const employed =
      Math.round((+day(month.last) - +day(startDate)) / 864e5) + 1;
    return ((allowance / 12) * employed) / month.length;
  };
  return {
    entitlement: months.reduce((sum, month) => sum + share(month), 0),
    earnedBy: (on: string) =>
      months
        .filter((month) => month.last <= on)
        .reduce((sum, month) => sum + share(month), 0),
    next: (() => {
      const month = months.find((month) => month.last >= today);
      return month
        ? {
            day: month.last,
            amount: share(month),
            label: `${round(share(month))} more on ${shortDayText(month.last)}`,
          }
        : undefined;
    })(),
  };
}

const round = (n: number) => Number(n.toFixed(2)).toString();

const generic = monthly("2026-01-01", 24);
const denmark = monthly("2025-09-01", 25);
const denmarkNew = monthly("2025-09-01", 25, "2026-03-16");

const cases: Case[] = [
  {
    title: "Generic monthly",
    note: "Allowance 24 ÷ 12 a month, Leave year Jan–Dec",
    typeName: "Annual leave",
    colour: 0,
    yearStart: "2026-01-01",
    yearEnd: "2026-12-31",
    entitlement: generic.entitlement,
    carried: 3,
    earnedBy: generic.earnedBy,
    ...(generic.next && { next: generic.next }),
    timeOff: [
      { first: "2026-02-16", last: "2026-02-20", days: 5, state: "taken" },
      { first: "2026-05-05", last: "2026-05-08", days: 4, state: "taken" },
      { first: "2026-07-06", last: "2026-07-17", days: 10, state: "booked" },
      { first: "2026-10-26", last: "2026-10-28", days: 3, state: "awaiting" },
    ],
  },
  {
    title: "Denmark",
    note: "Allowance 25 a ferieår, 2.083 a month, Sep–Aug",
    typeName: "Ferie",
    colour: 1,
    yearStart: "2025-09-01",
    yearEnd: "2026-08-31",
    entitlement: denmark.entitlement,
    carried: 0,
    earnedBy: denmark.earnedBy,
    ...(denmark.next && { next: denmark.next }),
    timeOff: [
      { first: "2025-12-22", last: "2026-01-02", days: 8, state: "taken" },
      { first: "2026-04-01", last: "2026-04-03", days: 3, state: "taken" },
      { first: "2026-07-06", last: "2026-07-24", days: 15, state: "booked" },
    ],
  },
  {
    title: "Denmark, started 16 Mar",
    note: "Part month by calendar days; three weeks in July is forskud",
    typeName: "Ferie",
    colour: 1,
    yearStart: "2025-09-01",
    yearEnd: "2026-08-31",
    entitlement: denmarkNew.entitlement,
    carried: 0,
    earnedBy: denmarkNew.earnedBy,
    ...(denmarkNew.next && { next: denmarkNew.next }),
    timeOff: [
      { first: "2026-05-14", last: "2026-05-15", days: 2, state: "taken" },
      { first: "2026-07-06", last: "2026-07-24", days: 15, state: "awaiting" },
    ],
  },
  {
    title: "Japan",
    note: "Upfront 10, 6-month Waiting period (ii), started 1 Feb 2026, Apr–Mar",
    typeName: "Nenkyū",
    colour: 2,
    yearStart: "2026-04-01",
    yearEnd: "2027-03-31",
    entitlement: 10,
    // Feb–Mar 2026 earned in the year before, carried, credited with the rest.
    carried: 1.67,
    earnedBy: (on) => (on >= "2026-08-01" ? 11.67 : 0),
    next: {
      day: "2026-08-01",
      amount: 11.67,
      label: "All 11.67 yours on 1 Aug 2026, when the Waiting period ends",
    },
    timeOff: [
      { first: "2026-07-20", last: "2026-07-21", days: 2, state: "booked" },
      { first: "2026-09-14", last: "2026-09-18", days: 5, state: "awaiting" },
    ],
  },
];

// --- what a card needs -------------------------------------------------

function figuresOf(c: Case) {
  const full = c.entitlement + c.carried;
  const sum = (state: Chunk["state"]) =>
    c.timeOff
      .filter((chunk) => chunk.state === state)
      .reduce((total, chunk) => total + chunk.days, 0);
  const taken = sum("taken");
  const booked = sum("booked");
  const awaiting = sum("awaiting");
  // Carry-over is the Worker's whole at once (except Japan's, which the
  // Waiting period holds back, and earnedBy already includes).
  const earnedBy = (on: string) =>
    c.earnedBy(on) + (c.title === "Japan" ? 0 : c.carried);
  const earned = earnedBy(today);
  // Before it's earned: for each chunk in order, Standing Time off up to its
  // last day against what will have been earned by then (ticket 1033).
  let running = 0;
  const chunks = [...c.timeOff]
    .sort((a, b) => a.first.localeCompare(b.first))
    .map((chunk) => {
      running += chunk.days;
      const by = earnedBy(chunk.last);
      return { ...chunk, earnedThen: by, short: Math.max(0, running - by) };
    });
  return {
    full,
    taken,
    booked,
    awaiting,
    left: full - taken - booked - awaiting,
    earned,
    usableNow: earned - taken,
    chunks,
    earnedBy,
  };
}

type Figures = ReturnType<typeof figuresOf>;

const stateWord = {
  taken: "taken",
  booked: "booked",
  awaiting: "awaiting a decision",
} as const;

function Shortfalls({ f, approver }: { f: Figures; approver: boolean }) {
  const short = f.chunks.filter((chunk) => chunk.short > 0);
  if (short.length === 0) return null;
  return (
    <ul className="flex flex-col gap-0.5 text-xs font-medium text-amber-700 dark:text-amber-400">
      {short.map((chunk) => (
        <li key={chunk.first}>
          {shortDayText(chunk.first)} – {shortDayText(chunk.last)} (
          {stateWord[chunk.state]}): {round(chunk.short)} more than will have
          been earned by {shortDayText(chunk.last)}
          {approver && chunk.state === "awaiting" && (
            <span className="font-normal">
              {" "}
              · approving it is the agreement to take it early
            </span>
          )}
        </li>
      ))}
    </ul>
  );
}

function Head({ c }: { c: Case }) {
  return (
    <span className="flex items-baseline justify-between gap-2 text-sm">
      <span className="flex items-center gap-2 font-medium">
        <span
          aria-hidden
          className={cn(
            "size-2.5 shrink-0 rounded-full",
            typeColour(c.colour).solid,
          )}
        />
        {c.typeName}
      </span>
      <span className="text-xs text-muted-foreground">
        {shortDayText(c.yearStart)} – {shortDayText(c.yearEnd)}
      </span>
    </span>
  );
}

const pct = (n: number, of: number) =>
  `${Math.max(0, Math.min(100, of === 0 ? 0 : (n / of) * 100))}%`;

// --- A: full-year Balance unchanged, an "earned by today" marker --------

/**
 * The Balance keeps its full-year headline (ticket 1033). The bar gains a
 * tick where today's earned figure falls, and a line under it says what's
 * earned so far and when the next share lands.
 */
function VariantA({ c, approver }: { c: Case; approver: boolean }) {
  const f = figuresOf(c);
  const colour = typeColour(c.colour);
  return (
    <div className="flex w-80 flex-col gap-1.5 p-1">
      <Head c={c} />
      <span className="tabular-nums">
        <strong className="text-2xl font-semibold">{round(f.left)}</strong>
        <span className="text-sm text-muted-foreground">
          {" "}
          of {round(f.full)} days left this year
        </span>
      </span>
      <span className="relative">
        <span className="flex h-2 overflow-hidden rounded-full bg-muted">
          <span
            className={colour.solid}
            style={{ width: pct(f.taken, f.full) }}
          />
          <span
            className={cn(colour.solid, "opacity-60")}
            style={{ width: pct(f.booked, f.full) }}
          />
          <span
            className="bg-[repeating-linear-gradient(135deg,var(--color-amber-500)_0_3px,transparent_3px_6px)]"
            style={{ width: pct(f.awaiting, f.full) }}
          />
        </span>
        <span
          aria-hidden
          className="absolute -top-1 -bottom-1 w-0.5 bg-foreground"
          style={{ left: pct(f.earned, f.full) }}
        />
      </span>
      <span className="text-xs text-muted-foreground">
        {f.taken} taken · {f.booked} booked · {f.awaiting} awaiting a decision
      </span>
      <span className="text-xs">
        <span className="font-medium">Earned so far</span> {round(f.earned)} of{" "}
        {round(f.full)}
        {c.next && (
          <span className="text-muted-foreground"> · {c.next.label}</span>
        )}
      </span>
      <Shortfalls f={f} approver={approver} />
    </div>
  );
}

// --- B: two headline figures, now and by year end ----------------------

/**
 * Two figures side by side: what can be taken now (earned less taken), and
 * what the year will come to (the Balance). Each with its own bar.
 */
function VariantB({ c, approver }: { c: Case; approver: boolean }) {
  const f = figuresOf(c);
  const colour = typeColour(c.colour);
  return (
    <div className="flex w-96 flex-col gap-2 rounded-md border p-3">
      <Head c={c} />
      <div className="grid grid-cols-2 gap-3">
        <div className="flex flex-col gap-1">
          <span className="text-xs text-muted-foreground">
            Earned, not taken
          </span>
          <strong
            className={cn(
              "text-2xl font-semibold tabular-nums",
              f.usableNow < 0 && "text-amber-700 dark:text-amber-400",
            )}
          >
            {round(f.usableNow)}
          </strong>
          <span className="flex h-1.5 overflow-hidden rounded-full bg-muted">
            <span
              className={colour.solid}
              style={{ width: pct(f.taken, f.earned) }}
            />
          </span>
          <span className="text-xs text-muted-foreground">
            {round(f.earned)} earned by today · {f.taken} taken
          </span>
        </div>
        <div className="flex flex-col gap-1">
          <span className="text-xs text-muted-foreground">
            Left at year end
          </span>
          <strong className="text-2xl font-semibold tabular-nums">
            {round(f.left)}
          </strong>
          <span className="flex h-1.5 overflow-hidden rounded-full bg-muted">
            <span
              className={colour.solid}
              style={{ width: pct(f.taken, f.full) }}
            />
            <span
              className={cn(colour.solid, "opacity-60")}
              style={{ width: pct(f.booked, f.full) }}
            />
            <span
              className="bg-amber-500/60"
              style={{ width: pct(f.awaiting, f.full) }}
            />
          </span>
          <span className="text-xs text-muted-foreground">
            of {round(f.full)} · {f.booked} booked · {f.awaiting} awaiting
          </span>
        </div>
      </div>
      {c.next && <span className="text-xs">{c.next.label}</span>}
      <Shortfalls f={f} approver={approver} />
    </div>
  );
}

// --- C: the year as a staircase, Time off plotted against it ------------

/**
 * The year as months: a staircase of what's earned by each month's end,
 * and a line of Standing Time off against it, so a booking above the
 * stair is leave before it's earned. The Balance stays the headline.
 */
function VariantC({ c, approver }: { c: Case; approver: boolean }) {
  const f = figuresOf(c);
  const colour = typeColour(c.colour);
  const months = monthsOf(c.yearStart);
  const top = Math.max(f.full, f.taken + f.booked + f.awaiting);
  const usedBy = (on: string) =>
    f.chunks
      .filter((chunk) => chunk.first <= on)
      .reduce((sum, chunk) => sum + chunk.days, 0);
  return (
    <div className="flex w-[28rem] flex-col gap-2 p-1">
      <Head c={c} />
      <span className="tabular-nums">
        <strong className="text-2xl font-semibold">{round(f.left)}</strong>
        <span className="text-sm text-muted-foreground">
          {" "}
          of {round(f.full)} left · {round(f.earned)} earned so far
        </span>
      </span>
      <ol className="flex h-24 items-end gap-px" aria-label="Earned by month">
        {months.map((month) => {
          const earned = f.earnedBy(month.last);
          const used = usedBy(month.last);
          const past = month.last < today;
          const over = used > earned + 1e-9;
          return (
            <li
              key={month.first}
              className="relative flex h-full flex-1 flex-col justify-end"
              title={`${shortDayText(month.last)}: ${round(earned)} earned, ${used} used`}
            >
              <span
                className={cn(
                  colour.solid,
                  past ? "opacity-70" : "opacity-25",
                  month.first <= today && today <= month.last && "opacity-45",
                )}
                style={{ height: pct(earned, top) }}
              />
              <span
                aria-hidden
                className={cn(
                  "absolute inset-x-0 h-0.5",
                  over ? "bg-amber-500" : "bg-foreground",
                )}
                style={{ bottom: pct(used, top) }}
              />
              <span className="absolute inset-x-0 -bottom-4 text-center text-[10px] text-muted-foreground">
                {day(month.first).toLocaleString("en-GB", {
                  month: "narrow",
                  timeZone: "UTC",
                })}
              </span>
            </li>
          );
        })}
      </ol>
      <span className="mt-3 text-xs text-muted-foreground">
        Bars: earned by each month’s end (pale ahead of today) · line: Time off
        taken, booked and awaiting by then
      </span>
      <Shortfalls f={f} approver={approver} />
    </div>
  );
}

// --- the switcher ------------------------------------------------------

const variants = {
  A: { name: "Earned marker on the full-year bar", View: VariantA },
  B: { name: "Two figures: earned now, left at year end", View: VariantB },
  C: { name: "Staircase of months", View: VariantC },
} as const;
type Key = keyof typeof variants;
const keys = Object.keys(variants) as Key[];

export function AccrualBalancePrototype() {
  const [params, setParams] = useSearchParams();
  const key = (params.get("variant") ?? "A") as Key;
  const current = variants[key] ?? variants.A;
  const approver = params.get("approver") === "1";

  const go = (step: number) => {
    const next = keys[(keys.indexOf(key) + step + keys.length) % keys.length]!;
    setParams(
      (prev) => {
        prev.set("variant", next);
        return prev;
      },
      { replace: true, preventScrollReset: true },
    );
  };
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement;
      if (target.closest("input, textarea, [contenteditable]")) return;
      if (event.key === "ArrowLeft") go(-1);
      if (event.key === "ArrowRight") go(1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  if (!import.meta.env.DEV) return null;
  const { View } = current;
  return (
    <section
      aria-label="Accrual prototype"
      className="flex flex-col gap-4 rounded-lg border-2 border-dashed border-fuchsia-400 p-4"
    >
      <p className="text-xs font-medium text-fuchsia-700">
        PROTOTYPE · Balances on Accrual, made-up figures, today{" "}
        {shortDayText(today)} · as {approver ? "an Approver" : "the Worker"}
      </p>
      <ul className="flex flex-wrap gap-x-10 gap-y-6">
        {cases.map((c) => (
          <li key={c.title} className="flex flex-col gap-1">
            <span className="text-[11px] text-fuchsia-700">
              {c.title}: {c.note}
            </span>
            <View c={c} approver={approver} />
          </li>
        ))}
      </ul>
      <div className="fixed bottom-4 left-1/2 z-50 flex -translate-x-1/2 items-center gap-3 rounded-full bg-zinc-900 px-4 py-2 text-sm text-white shadow-lg">
        <button type="button" onClick={() => go(-1)} aria-label="Previous">
          ←
        </button>
        <span>
          {key} ({current.name})
        </span>
        <button type="button" onClick={() => go(1)} aria-label="Next">
          →
        </button>
        <button
          type="button"
          className="ml-2 rounded-full bg-white/15 px-2 text-xs"
          onClick={() =>
            setParams(
              (prev) => {
                if (approver) prev.delete("approver");
                else prev.set("approver", "1");
                return prev;
              },
              { replace: true, preventScrollReset: true },
            )
          }
        >
          {approver ? "Approver" : "Worker"}
        </button>
      </div>
    </section>
  );
}
