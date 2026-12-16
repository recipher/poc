/* eslint-disable */
/**
 * PROTOTYPE (#848), throwaway, never merged: what My time off, the Time off
 * request form, Team and Balances look like when a Type counts in hours and
 * a Worker's days differ in length, and how an Allowance pro-rated by a
 * Working pattern explains itself. Three variants, flipped by `?variant=`,
 * on three pages, flipped by `?page=`. All the data is made up, in memory.
 *
 *   A: Sentences. "94h 19m", cards as today, the popover explains in words.
 *   B: Ledger. "94:19", Balances as a table, every figure broken down in rows.
 *   C: Shapes. "94 h 19 min", each day drawn at its length, the Leave year
 *      drawn split at the pattern's date.
 */
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@poc/ui/components/dialog";
import { Button } from "@poc/ui/components/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@poc/ui/components/popover";
import { cn } from "@poc/ui/lib/utils";
import { Fragment, useState } from "react";

// ---------------------------------------------------------------- the data

type Minutes = number;
/** Monday first, minutes a day. */
type Week = readonly [Minutes, Minutes, Minutes, Minutes, Minutes, Minutes, Minutes];
interface Pattern {
  from: string;
  week: Week;
}

const h = (hours: number, minutes = 0) => hours * 60 + minutes;
const today = "2026-06-10";
const year = { start: "2026-01-01", end: "2026-12-31" };
const standardDay = h(7, 30);
const fullTimeWeek = h(37, 30);
const fullTimeDays = 5;
const worker = "Maya Lindqvist";
const patterns: readonly Pattern[] = [
  {
    from: "2024-09-02",
    week: [h(7, 30), h(7, 30), h(7, 30), h(7, 30), h(7, 30), 0, 0],
  },
  { from: "2026-07-01", week: [h(8), h(8), h(4), h(8), 0, 0, 0] },
];
const holidays: Record<string, string> = {
  "2026-01-01": "New Year’s Day",
  "2026-04-03": "Good Friday",
  "2026-04-06": "Easter Monday",
  "2026-05-04": "Early May bank holiday",
  "2026-05-25": "Spring bank holiday",
  "2026-08-31": "Summer bank holiday",
  "2026-12-25": "Christmas Day",
  "2026-12-28": "Boxing Day (substitute)",
};

type Unit = "hours" | "days";
interface TypeShown {
  id: string;
  name: string;
  unit: Unit;
  colour: string;
  counts: boolean;
  /** In the Type's unit: minutes in hours, days in days. */
  allowance?: number;
  proRate?: boolean;
  adjustment?: { amount: number; why: string; date: string };
}
const types: readonly TypeShown[] = [
  {
    id: "annual",
    name: "Annual leave",
    unit: "hours",
    colour: "bg-emerald-500",
    counts: true,
    allowance: h(187, 30),
    proRate: true,
    adjustment: { amount: h(4), why: "Long service", date: "2026-02-02" },
  },
  {
    id: "volunteering",
    name: "Volunteering",
    unit: "days",
    colour: "bg-sky-500",
    counts: true,
    allowance: 5,
    proRate: true,
  },
  {
    id: "sick",
    name: "Sick leave",
    unit: "hours",
    colour: "bg-rose-500",
    counts: false,
  },
];

type State = "taken" | "booked" | "awaiting";
interface Off {
  typeId: string;
  firstDay: string;
  lastDay: string;
  startsAfternoon?: boolean;
  endsMorning?: boolean;
  state: State;
}
const timeOff: readonly Off[] = [
  { typeId: "annual", firstDay: "2026-02-16", lastDay: "2026-02-20", state: "taken" },
  { typeId: "volunteering", firstDay: "2026-03-12", lastDay: "2026-03-12", state: "taken" },
  { typeId: "annual", firstDay: "2026-04-02", lastDay: "2026-04-02", startsAfternoon: true, state: "taken" },
  { typeId: "sick", firstDay: "2026-05-05", lastDay: "2026-05-06", state: "taken" },
  { typeId: "annual", firstDay: "2026-07-22", lastDay: "2026-07-22", state: "booked" },
  { typeId: "volunteering", firstDay: "2026-07-29", lastDay: "2026-07-29", state: "booked" },
  { typeId: "annual", firstDay: "2026-08-24", lastDay: "2026-09-04", state: "awaiting" },
];

// ----------------------------------------------------------- the counting

const ms = 86_400_000;
const num = (date: string) => Date.parse(`${date}T00:00:00Z`) / ms;
const iso = (n: number) => new Date(n * ms).toISOString().slice(0, 10);
const weekday = (date: string) => (new Date(num(date) * ms).getUTCDay() + 6) % 7;
const dayNames = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sept", "Oct", "Nov", "Dec"];
const short = (date: string) =>
  `${Number(date.slice(8))} ${months[Number(date.slice(5, 7)) - 1]}`;
const dayText = (date: string) => `${dayNames[weekday(date)]} ${short(date)}`;

const patternOn = (date: string) =>
  [...patterns].reverse().find(({ from }) => from <= date)!;
const lengthOn = (date: string) => patternOn(date).week[weekday(date)]!;

interface CountedDay {
  date: string;
  /** The day's length, whatever is taken of it. */
  length: Minutes;
  /** What it costs in minutes, a Half day half. */
  minutes: Minutes;
  /** What it costs in days. */
  days: number;
  half?: "morning" | "afternoon";
  /** Why it isn't counted, when it isn't. */
  skipped?: string;
}

function countDays(off: Omit<Off, "state" | "typeId">): CountedDay[] {
  const out: CountedDay[] = [];
  for (let n = num(off.firstDay); n <= num(off.lastDay); n++) {
    const date = iso(n);
    const length = lengthOn(date);
    if (holidays[date]) {
      out.push({ date, length, minutes: 0, days: 0, skipped: holidays[date] });
      continue;
    }
    if (length === 0) {
      out.push({
        date,
        length,
        minutes: 0,
        days: 0,
        skipped: weekday(date) >= 5 ? "weekend" : "not a Working day",
      });
      continue;
    }
    const first = date === off.firstDay && off.startsAfternoon;
    const last = date === off.lastDay && off.endsMorning;
    if (first && last) {
      out.push({ date, length, minutes: 0, days: 0, skipped: "nothing left of it" });
    } else if (first || last) {
      // The morning takes any odd minute.
      const morning = Math.ceil(length / 2);
      out.push({
        date,
        length,
        minutes: first ? length - morning : morning,
        days: 0.5,
        half: first ? "afternoon" : "morning",
      });
    } else out.push({ date, length, minutes: length, days: 1 });
  }
  return out;
}

const costOf = (type: TypeShown, days: readonly CountedDay[]) =>
  days.reduce((sum, day) => sum + (type.unit === "hours" ? day.minutes : day.days), 0);

/** A Leave year's parts, split at each pattern's date. */
function periods() {
  const cuts = patterns
    .map(({ from }) => from)
    .filter((from) => from > year.start && from <= year.end);
  const starts = [year.start, ...cuts];
  const length = num(year.end) - num(year.start) + 1;
  return starts.map((from, index) => {
    const to = index + 1 < starts.length ? iso(num(starts[index + 1]!) - 1) : year.end;
    const { week } = patternOn(from);
    const weekMinutes = week.reduce((a, b) => a + b, 0);
    const weekDays = week.filter((m) => m > 0).length;
    const days = num(to) - num(from) + 1;
    return { from, to, days, of: length, week, weekMinutes, weekDays };
  });
}

function entitlementOf(type: TypeShown) {
  const parts = periods().map((period) => {
    const share =
      type.unit === "hours"
        ? Math.min(1, period.weekMinutes / fullTimeWeek)
        : Math.min(1, period.weekDays / fullTimeDays);
    const exact = (type.allowance! * period.days * (type.proRate ? share : 1)) / period.of;
    return { ...period, share, exact };
  });
  const exact = parts.reduce((sum, part) => sum + part.exact, 0);
  const proRated =
    type.unit === "hours" ? Math.ceil(exact - 1e-9) : Math.ceil(exact * 2 - 1e-9) / 2;
  const total = proRated + (type.adjustment?.amount ?? 0);
  return { parts, exact, proRated, total };
}

function balanceOf(type: TypeShown) {
  const sums: Record<State, number> = { taken: 0, booked: 0, awaiting: 0 };
  for (const off of timeOff.filter(({ typeId }) => typeId === type.id)) {
    sums[off.state] += costOf(type, countDays(off));
  }
  const entitlement = entitlementOf(type);
  return {
    ...sums,
    entitlement,
    left: entitlement.total - sums.taken - sums.booked - sums.awaiting,
  };
}

// --------------------------------------------------- each variant's words

type Format = (minutes: number) => string;
const hm: Format = (m) => {
  const sign = m < 0 ? "−" : "";
  const a = Math.abs(Math.round(m));
  const hours = Math.floor(a / 60);
  const minutes = a % 60;
  return `${sign}${hours}h${minutes ? ` ${minutes}m` : ""}`;
};
const colon: Format = (m) => {
  const sign = m < 0 ? "−" : "";
  const a = Math.abs(Math.round(m));
  return `${sign}${Math.floor(a / 60)}:${String(a % 60).padStart(2, "0")}`;
};
const spaced: Format = (m) => {
  const sign = m < 0 ? "−" : "";
  const a = Math.abs(Math.round(m));
  const hours = Math.floor(a / 60);
  const minutes = a % 60;
  return `${sign}${hours} h${minutes ? ` ${minutes} min` : ""}`;
};
const daysWords = (d: number) => {
  const whole = Math.floor(d);
  const half = d - whole >= 0.5;
  const figure = half ? (whole === 0 ? "½" : `${whole}½`) : String(whole);
  return `${figure} ${d === 1 ? "day" : "days"}`;
};
const amount = (type: TypeShown, value: number, format: Format) =>
  type.unit === "hours" ? format(value) : daysWords(value);
const spanText = (off: Pick<Off, "firstDay" | "lastDay">) =>
  off.firstDay === off.lastDay
    ? dayText(off.firstDay)
    : `${short(off.firstDay)} – ${short(off.lastDay)}`;
const percent = (share: number) => `${Math.round(share * 1000) / 10}%`;
const typeOf = (id: string) => types.find((type) => type.id === id)!;
const stateWords: Record<State, string> = {
  taken: "Taken",
  booked: "Booked",
  awaiting: "Awaiting a decision",
};

// ------------------------------------------------------------------ pages

export type Page = "mine" | "form" | "team";
export type Variant = "A" | "B" | "C";

export function HoursPrototype({ page, variant }: { page: Page; variant: Variant }) {
  if (page === "form") return <FormPage variant={variant} />;
  if (page === "team") return <TeamPage variant={variant} />;
  return <MinePage variant={variant} />;
}

function MinePage({ variant }: { variant: Variant }) {
  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-semibold">My time off</h1>
          <p className="text-sm text-muted-foreground">
            Leave year {short(year.start)} – {short(year.end)} · today {short(today)}
          </p>
        </div>
        <Button>Request time off</Button>
      </header>
      <Balances variant={variant} />
      <CalendarSection variant={variant} />
    </div>
  );
}

function Balances({ variant, forApprover = false }: { variant: Variant; forApprover?: boolean }) {
  const counting = types.filter((type) => type.counts);
  if (variant === "B") return <LedgerBalances types={counting} />;
  return (
    <ul className="flex flex-wrap gap-x-10 gap-y-4">
      {counting.map((type) =>
        variant === "A" ? (
          <li key={type.id} className="w-80">
            <SentenceCard type={type} forApprover={forApprover} />
          </li>
        ) : (
          <li key={type.id} className="w-80">
            <ShapeCard type={type} />
          </li>
        ),
      )}
    </ul>
  );
}

// ---------------------------------------------------------------- A cards

function Bar({ type, taken, booked, awaiting, whole }: {
  type: TypeShown;
  taken: number;
  booked: number;
  awaiting: number;
  whole: number;
}) {
  const width = (n: number) => `${(n / Math.max(whole, taken + booked + awaiting)) * 100}%`;
  return (
    <span aria-hidden className="flex h-2 overflow-hidden rounded-full bg-muted">
      <span className={type.colour} style={{ width: width(taken) }} />
      <span className={cn(type.colour, "opacity-60")} style={{ width: width(booked) }} />
      <span
        className="bg-[repeating-linear-gradient(135deg,var(--color-amber-500)_0_3px,transparent_3px_6px)]"
        style={{ width: width(awaiting) }}
      />
    </span>
  );
}

function SentenceCard({ type, forApprover }: { type: TypeShown; forApprover: boolean }) {
  const balance = balanceOf(type);
  const { entitlement } = balance;
  const a = (n: number) => amount(type, n, hm);
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          className="flex w-full flex-col gap-1.5 rounded-md p-1 text-left hover:bg-muted/50"
        >
          <span className="flex items-baseline justify-between gap-2 text-sm">
            <span className="flex items-center gap-2 font-medium">
              <span className={cn("size-2.5 rounded-full", type.colour)} />
              {type.name}
            </span>
            <span>
              <strong className="font-semibold">{a(balance.left)} left</strong>{" "}
              <span className="text-muted-foreground">of {a(entitlement.total)}</span>
            </span>
          </span>
          <span className="text-xs text-muted-foreground">
            {short(year.start)} – {short(year.end)}
          </span>
          <Bar type={type} {...balance} whole={entitlement.total} />
          <span className="text-xs text-muted-foreground">
            {a(balance.taken)} taken · {a(balance.booked)} booked · {a(balance.awaiting)}{" "}
            awaiting a decision
          </span>
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="flex w-96 flex-col gap-2 text-sm">
        <p className="font-medium">How this Entitlement is made up</p>
        <p>
          The Policy gives {a(type.allowance!)} of {type.name} a Leave year to someone working a
          full-time week,{" "}
          {type.unit === "hours"
            ? `${hm(fullTimeWeek)}`
            : `${fullTimeDays} days`}
          .
        </p>
        {entitlement.parts.length > 1 ? (
          <>
            <p>
              {forApprover ? `${worker}’s` : "Your"} Working pattern changes on{" "}
              {short(entitlement.parts[1]!.from)}, so the Leave year is pro-rated in parts:
            </p>
            <ul className="flex list-disc flex-col gap-1 pl-5">
              {entitlement.parts.map((part) => (
                <li key={part.from}>
                  {short(part.from)} – {short(part.to)},{" "}
                  {type.unit === "hours"
                    ? `${hm(part.weekMinutes)} a week`
                    : `${part.weekDays} days a week`}
                  {part.share >= 1
                    ? ", full-time: "
                    : `, ${percent(part.share)} of full-time: `}
                  {a(part.exact)}
                </li>
              ))}
            </ul>
            <p>
              That comes to {a(entitlement.proRated)}, rounded up to the nearest{" "}
              {type.unit === "hours" ? "minute" : "half day"}.
            </p>
          </>
        ) : null}
        {type.adjustment && (
          <p>
            An Adjustment on {short(type.adjustment.date)} adds {a(type.adjustment.amount)}:{" "}
            {type.adjustment.why}.
          </p>
        )}
        <p>
          That’s an Entitlement of <strong>{a(entitlement.total)}</strong> from{" "}
          {short(year.start)} to {short(year.end)}.
        </p>
        {type.unit === "days" && (
          <p className="text-muted-foreground">
            {type.name} counts in days: each Working day is a day, however long.
          </p>
        )}
      </PopoverContent>
    </Popover>
  );
}

// ---------------------------------------------------------------- B ledger

function LedgerBalances({ types }: { types: readonly TypeShown[] }) {
  const [open, setOpen] = useState<string | undefined>("annual");
  return (
    <section aria-label="Balances" className="overflow-x-auto rounded-lg border">
      <table className="w-full text-sm">
        <thead className="bg-muted/50 text-left text-xs text-muted-foreground">
          <tr>
            <th className="px-3 py-2 font-medium">Type</th>
            <th className="px-3 py-2 font-medium">Counts in</th>
            <th className="px-3 py-2 text-right font-medium">Entitlement</th>
            <th className="px-3 py-2 text-right font-medium">Taken</th>
            <th className="px-3 py-2 text-right font-medium">Booked</th>
            <th className="px-3 py-2 text-right font-medium">Awaiting</th>
            <th className="px-3 py-2 text-right font-medium">Left</th>
          </tr>
        </thead>
        <tbody>
          {types.map((type) => {
            const balance = balanceOf(type);
            const a = (n: number) => amount(type, n, colon);
            const isOpen = open === type.id;
            return (
              <Fragment key={type.id}>
                <tr
                  className="cursor-pointer border-t hover:bg-muted/30"
                  onClick={() => setOpen(isOpen ? undefined : type.id)}
                >
                  <td className="px-3 py-2 font-medium">
                    <span className="flex items-center gap-2">
                      <span className="w-3 text-muted-foreground">{isOpen ? "▾" : "▸"}</span>
                      <span className={cn("size-2.5 rounded-full", type.colour)} />
                      {type.name}
                    </span>
                  </td>
                  <td className="px-3 py-2 text-muted-foreground">
                    {type.unit === "hours" ? "hours (h:mm)" : "days"}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">{a(balance.entitlement.total)}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{a(balance.taken)}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{a(balance.booked)}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{a(balance.awaiting)}</td>
                  <td className="px-3 py-2 text-right font-semibold tabular-nums">{a(balance.left)}</td>
                </tr>
                {isOpen && (
                  <tr className="border-t bg-muted/20">
                    <td colSpan={7} className="px-3 py-3">
                      <LedgerBreakdown type={type} />
                    </td>
                  </tr>
                )}
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </section>
  );
}

function LedgerBreakdown({ type }: { type: TypeShown }) {
  const { entitlement } = balanceOf(type);
  const a = (n: number) => amount(type, n, colon);
  const exact = (n: number) =>
    type.unit === "hours" ? colon(n) : `${Math.round(n * 100) / 100}`;
  return (
    <div className="flex flex-col gap-2 pl-5">
      <p className="text-xs font-medium text-muted-foreground">
        How the Entitlement is made up: Allowance {a(type.allowance!)} for a full-time week of{" "}
        {type.unit === "hours" ? colon(fullTimeWeek) : `${fullTimeDays} days`}
      </p>
      <table className="w-full max-w-3xl text-xs">
        <thead className="text-left text-muted-foreground">
          <tr>
            <th className="py-1 font-medium">Part of the Leave year</th>
            <th className="py-1 font-medium">Working pattern</th>
            <th className="py-1 text-right font-medium">Days of the year</th>
            <th className="py-1 text-right font-medium">Of full-time</th>
            <th className="py-1 text-right font-medium">Gives</th>
          </tr>
        </thead>
        <tbody>
          {entitlement.parts.map((part) => (
            <tr key={part.from} className="border-t">
              <td className="py-1">
                {short(part.from)} – {short(part.to)}
              </td>
              <td className="py-1 text-muted-foreground">
                {part.week
                  .map((m, i) => (m ? `${dayNames[i]} ${colon(m)}` : undefined))
                  .filter(Boolean)
                  .join(", ")}{" "}
                ={" "}
                {type.unit === "hours" ? colon(part.weekMinutes) : `${part.weekDays} days`}
              </td>
              <td className="py-1 text-right tabular-nums">
                {part.days} of {part.of}
              </td>
              <td className="py-1 text-right tabular-nums">{percent(part.share)}</td>
              <td className="py-1 text-right tabular-nums">{exact(part.exact)}</td>
            </tr>
          ))}
          <tr className="border-t">
            <td className="py-1" colSpan={4}>
              Pro-rated, rounded up to the {type.unit === "hours" ? "minute" : "half day"}
            </td>
            <td className="py-1 text-right tabular-nums">{a(entitlement.proRated)}</td>
          </tr>
          {type.adjustment && (
            <tr className="border-t">
              <td className="py-1" colSpan={4}>
                Adjustment, {short(type.adjustment.date)}: {type.adjustment.why}
              </td>
              <td className="py-1 text-right tabular-nums">+{a(type.adjustment.amount)}</td>
            </tr>
          )}
          <tr className="border-t font-semibold">
            <td className="py-1" colSpan={4}>
              Entitlement
            </td>
            <td className="py-1 text-right tabular-nums">{a(entitlement.total)}</td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}

// ---------------------------------------------------------------- C shapes

/** The Leave year drawn as a strip, each part at its width, its height its share. */
function YearStrip({ type }: { type: TypeShown }) {
  const { parts } = entitlementOf(type);
  return (
    <span className="flex flex-col gap-1">
      <span aria-hidden className="flex h-6 items-end gap-px">
        {parts.map((part) => (
          <span
            key={part.from}
            className="flex h-full flex-col justify-end bg-muted"
            style={{ width: `${(part.days / part.of) * 100}%` }}
          >
            <span className={cn(type.colour, "opacity-40")} style={{ height: `${part.share * 100}%` }} />
          </span>
        ))}
      </span>
      <span className="flex gap-px text-[11px] text-muted-foreground">
        {parts.map((part) => (
          <span key={part.from} style={{ width: `${(part.days / part.of) * 100}%` }}>
            from {short(part.from)}:{" "}
            {type.unit === "hours" ? spaced(part.weekMinutes) : `${part.weekDays} days`}/wk
            {part.share < 1 && ` · ${percent(part.share)}`}
          </span>
        ))}
      </span>
    </span>
  );
}

function ShapeCard({ type }: { type: TypeShown }) {
  const balance = balanceOf(type);
  const { entitlement } = balance;
  const a = (n: number) => amount(type, n, spaced);
  return (
    <div className="flex flex-col gap-2 rounded-lg border p-3">
      <span className="flex items-baseline justify-between gap-2 text-sm">
        <span className="flex items-center gap-2 font-medium">
          <span className={cn("size-2.5 rounded-full", type.colour)} />
          {type.name}
        </span>
        <span className="text-xs text-muted-foreground">
          {type.unit === "hours" ? "in hours" : "in days"}
        </span>
      </span>
      <span className="text-2xl font-semibold tabular-nums">
        {a(balance.left)}
        <span className="text-sm font-normal text-muted-foreground"> left of {a(entitlement.total)}</span>
      </span>
      <Bar type={type} {...balance} whole={entitlement.total} />
      <span className="text-xs text-muted-foreground">
        {a(balance.taken)} taken · {a(balance.booked)} booked · {a(balance.awaiting)} awaiting
      </span>
      <span className="mt-1 text-xs font-medium">Your Allowance across the Leave year</span>
      <YearStrip type={type} />
      <span className="text-xs text-muted-foreground">
        {a(type.allowance!)} full-time, pro-rated to {a(entitlement.proRated)}
        {type.adjustment && `, + ${a(type.adjustment.amount)} ${type.adjustment.why}`}
      </span>
    </div>
  );
}

/** A run of days, each a column as tall as its length, the part taken filled. */
function DayColumns({ days, type, max = h(8) }: { days: readonly CountedDay[]; type: TypeShown; max?: number }) {
  return (
    <div className="flex items-end gap-1">
      {days.map((day) => (
        <div key={day.date} className="flex w-11 flex-col items-center gap-1">
          <span className="text-[11px] tabular-nums text-muted-foreground">
            {day.skipped ? "–" : type.unit === "hours" ? spaced(day.minutes) : daysWords(day.days)}
          </span>
          <span className="flex h-16 w-full flex-col justify-end rounded-sm bg-muted/40">
            {day.length > 0 && (
              <span
                className={cn(
                  "flex w-full rounded-sm",
                  day.half === "afternoon" ? "flex-col" : "flex-col-reverse",
                  day.skipped && "opacity-30",
                )}
                style={{ height: `${(day.length / max) * 100}%` }}
              >
                <span className={cn("flex-1", day.half || day.skipped ? "bg-muted" : type.colour)} />
                {day.half && <span className={cn("flex-1", type.colour)} />}
              </span>
            )}
          </span>
          <span className="text-[11px] leading-tight">{dayNames[weekday(day.date)]}</span>
          <span className="text-[11px] leading-tight text-muted-foreground">{short(day.date)}</span>
        </div>
      ))}
    </div>
  );
}

// ------------------------------------------------------------ Time off list

function TimeOffList({ variant }: { variant: Variant }) {
  const format = variant === "A" ? hm : variant === "B" ? colon : spaced;
  return (
    <section aria-label="This year’s time off" className="flex flex-col gap-2">
      <h2 className="text-sm font-medium">This Leave year’s time off</h2>
      <p className="text-xs text-muted-foreground">
        (Stands in for the year calendar and its Time off dialog: what a piece of Time off says it
        counts.)
      </p>
      <ul className="flex flex-col divide-y rounded-lg border text-sm">
        {timeOff.map((off) => {
          const type = typeOf(off.typeId);
          const days = countDays(off);
          const cost = costOf(type, days);
          const counted = days.filter((day) => !day.skipped);
          return (
            <li key={off.firstDay + off.typeId} className="flex flex-col gap-1 px-3 py-2">
              <span className="flex flex-wrap items-baseline gap-x-3">
                <span className="flex items-center gap-2 font-medium">
                  <span className={cn("size-2.5 rounded-full", type.colour)} />
                  {type.name}
                </span>
                <span>{spanText(off)}</span>
                <span className="text-muted-foreground">
                  {amount(type, cost, format)}
                  {!type.counts && ", not against an Entitlement"}
                </span>
                <span className="ml-auto text-xs text-muted-foreground">{stateWords[off.state]}</span>
              </span>
              {variant === "A" && type.unit === "hours" && counted.length > 1 && <DaysSentence days={days} />}
              {variant === "B" && <DaysTable days={days} type={type} />}
              {variant === "C" && <DayColumns days={days.filter((d) => weekday(d.date) < 5 || !d.skipped)} type={type} />}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function DaysSentence({ days }: { days: readonly CountedDay[] }) {
  const counted = days.filter((day) => !day.skipped);
  const lengths = new Set(counted.map((day) => day.minutes));
  const skipped = days.filter((day) => day.skipped && weekday(day.date) < 5);
  return (
    <span className="text-xs text-muted-foreground">
      {lengths.size === 1
        ? `${counted.length} Working days of ${hm(counted[0]!.minutes)}`
        : counted
            .map((day) => `${dayNames[weekday(day.date)]} ${hm(day.minutes)}${day.half ? ` (${day.half})` : ""}`)
            .join(", ")}
      {skipped.length > 0 &&
        `. Not counted: ${skipped.map((day) => `${dayText(day.date)}, ${day.skipped}`).join("; ")}`}
      .
    </span>
  );
}

function DaysTable({ days, type }: { days: readonly CountedDay[]; type: TypeShown }) {
  const shown = days.filter((day) => weekday(day.date) < 5 || !day.skipped);
  return (
    <table className="w-full max-w-md text-xs">
      <tbody>
        {shown.map((day) => (
          <tr key={day.date} className={cn(day.skipped && "text-muted-foreground")}>
            <td className="w-28 py-0.5">{dayText(day.date)}</td>
            <td className="w-20 py-0.5 text-muted-foreground tabular-nums">
              {day.length ? `${colon(day.length)} day` : "—"}
            </td>
            <td className="py-0.5">{day.skipped ?? (day.half ? `${day.half} only` : "all day")}</td>
            <td className="py-0.5 text-right tabular-nums">
              {day.skipped ? "0" : type.unit === "hours" ? colon(day.minutes) : daysWords(day.days)}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

// ------------------------------------------------------------------- form

function FormPage({ variant }: { variant: Variant }) {
  const [typeId, setTypeId] = useState("annual");
  const [firstDay, setFirstDay] = useState("2026-08-24");
  const [lastDay, setLastDay] = useState("2026-09-04");
  const [from, setFrom] = useState<"morning" | "afternoon">("morning");
  const [to, setTo] = useState<"end" | "midday">("end");
  const [half, setHalf] = useState<"all" | "morning" | "afternoon">("all");
  const type = typeOf(typeId);
  const valid = firstDay && lastDay && lastDay >= firstDay;
  const oneDay = firstDay === lastDay;
  const span = {
    firstDay,
    lastDay,
    startsAfternoon: oneDay ? half === "afternoon" : from === "afternoon",
    endsMorning: oneDay ? half === "morning" : to === "midday",
  };
  const days = valid ? countDays(span) : [];
  const cost = costOf(type, days);
  const format = variant === "A" ? hm : variant === "B" ? colon : spaced;
  const a = (n: number) => amount(type, n, format);
  const balance = type.counts ? balanceOf(type) : undefined;
  const leaves = balance && balance.left - cost;

  return (
    <div className="flex flex-col gap-6 lg:flex-row lg:items-start">
      <div className="flex w-full max-w-lg flex-col gap-4 rounded-xl border p-5 shadow-sm">
        <div>
          <h2 className="text-lg font-semibold">Request time off</h2>
          <p className="text-sm text-muted-foreground">
            Pick a Type and the days: the form says what they count and what happens next.
          </p>
        </div>
        <div className="grid grid-cols-2 gap-3 text-sm">
          <label className="flex flex-col gap-1">
            First day
            <input className="rounded-md border px-2 py-1.5" type="date" value={firstDay} onChange={(e) => setFirstDay(e.target.value)} />
          </label>
          <label className="flex flex-col gap-1">
            Last day
            <input className="rounded-md border px-2 py-1.5" type="date" value={lastDay} onChange={(e) => setLastDay(e.target.value)} />
          </label>
        </div>
        <label className="flex flex-col gap-1 text-sm">
          Type
          <select className="rounded-md border px-2 py-1.5" value={typeId} onChange={(e) => setTypeId(e.target.value)}>
            {types.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
                {variant !== "A" && ` (in ${t.unit})`}
              </option>
            ))}
          </select>
        </label>
        {oneDay ? (
          <Radios legend="Half days" value={half} onChange={setHalf} options={[["all", "All day"], ["morning", "Morning"], ["afternoon", "Afternoon"]]} />
        ) : (
          <>
            <Radios legend="Starts" value={from} onChange={setFrom} options={[["morning", "From the morning"], ["afternoon", "From the afternoon"]]} />
            <Radios legend="Ends" value={to} onChange={setTo} options={[["end", "To the end of the day"], ["midday", "To midday"]]} />
          </>
        )}
        <section aria-label="What it counts" className="flex flex-col gap-2 text-sm">
          {valid ? (
            <>
              <p>
                Counts <strong>{a(cost)}</strong>
                {cost === 0 && ": it has no Working days"}
              </p>
              {variant === "A" && type.unit === "hours" && <DaysSentence days={days} />}
              {variant === "A" && type.unit === "days" && (
                <span className="text-xs text-muted-foreground">
                  {type.name} counts in days, so each Working day is one, however long.
                  {days.some((d) => d.skipped && weekday(d.date) < 5) &&
                    ` Not counted: ${days
                      .filter((d) => d.skipped && weekday(d.date) < 5)
                      .map((d) => `${dayText(d.date)}, ${d.skipped}`)
                      .join("; ")}.`}
                </span>
              )}
              {variant === "B" && <DaysTable days={days} type={type} />}
              {variant === "C" && (
                <div className="overflow-x-auto">
                  <DayColumns days={days.filter((d) => weekday(d.date) < 5 || !d.skipped)} type={type} />
                </div>
              )}
              {leaves !== undefined && (
                <p className="text-muted-foreground">
                  Leaves {a(leaves)} of {type.name}.
                </p>
              )}
              {!type.counts && <p className="text-muted-foreground">{type.name} doesn’t count against an Entitlement.</p>}
            </>
          ) : (
            <p className="text-muted-foreground">Pick a first and a last day.</p>
          )}
          <p className="text-muted-foreground">Goes to an Approver to approve or decline.</p>
        </section>
        <div className="flex justify-end gap-2">
          <Button variant="ghost">Cancel</Button>
          <Button>Request leave</Button>
        </div>
      </div>
      <aside className="flex max-w-sm flex-col gap-2 text-xs text-muted-foreground">
        <p className="font-medium text-foreground">Try</p>
        <ul className="flex list-disc flex-col gap-1 pl-4">
          <li>24 Aug – 4 Sept: Fridays aren’t Working days, 31 Aug is a Holiday.</li>
          <li>Starts from the afternoon: half of an 8h Monday.</li>
          <li>A single Wednesday (e.g. 15 Jul), morning only: half of a 4h day.</li>
          <li>Volunteering, in days: each Working day is one, however long.</li>
          <li>A June span: before the pattern changes, 7h 30m days.</li>
        </ul>
      </aside>
    </div>
  );
}

function Radios<T extends string>({ legend, value, onChange, options }: {
  legend: string;
  value: T;
  onChange: (value: T) => void;
  options: readonly (readonly [T, string])[];
}) {
  return (
    <fieldset className="flex flex-col gap-1 text-sm">
      <legend className="mb-1">{legend}</legend>
      <div className="flex flex-wrap gap-4">
        {options.map(([key, label]) => (
          <label key={key} className="flex items-center gap-2">
            <input type="radio" checked={value === key} onChange={() => onChange(key)} />
            {label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

// ------------------------------------------------------------------- Team

function TeamPage({ variant }: { variant: Variant }) {
  const request = timeOff.find((off) => off.state === "awaiting")!;
  const type = typeOf(request.typeId);
  const days = countDays(request);
  const cost = costOf(type, days);
  const format = variant === "A" ? hm : variant === "B" ? colon : spaced;
  const a = (n: number) => amount(type, n, format);
  const balance = balanceOf(type);
  return (
    <div className="flex flex-col gap-8">
      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">Team · requests to decide</h2>
        <p className="text-xs text-muted-foreground">(Stands in for a Worker’s row in Team with their request open.)</p>
        <article className="flex max-w-xl flex-col gap-3 rounded-lg border border-amber-500/50 bg-amber-500/5 p-4 text-sm">
          <div className="flex flex-col gap-0.5">
            <p className="font-medium">{worker}</p>
            <p className="flex items-center gap-2 font-medium">
              <span className={cn("size-2.5 rounded-full", type.colour)} />
              {type.name}
            </p>
            <p>
              {spanText(request)}
              <span className="text-muted-foreground"> · {a(cost)}</span>
            </p>
          </div>
          {variant === "A" && <DaysSentence days={days} />}
          {variant === "B" && <DaysTable days={days} type={type} />}
          {variant === "C" && (
            <div className="overflow-x-auto">
              <DayColumns days={days.filter((d) => weekday(d.date) < 5 || !d.skipped)} type={type} />
            </div>
          )}
          <p className="text-muted-foreground">
            Leaves {a(balance.left)} of {type.name}
            {variant !== "A" && ` (of ${a(balance.entitlement.total)}, pro-rated by their Working pattern)`}.
          </p>
          <p className="text-muted-foreground">Also off then: Sam Okafor (25–26 Aug).</p>
          <div className="flex gap-2">
            <Button size="sm">Approve</Button>
            <Button size="sm" variant="outline">
              Decline
            </Button>
          </div>
        </article>
      </section>
      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">{worker} · Time off tab</h2>
        <p className="text-xs text-muted-foreground">(The Worker’s page in Team: the same Balances, as their Approver sees them.)</p>
        <Balances variant={variant} forApprover />
        <CalendarSection variant={variant} forApprover />
      </section>
    </div>
  );
}

// --------------------------------------------------------------- calendar

/**
 * The year calendar, as `YearCalendar` draws it, but with the Working
 * pattern deciding the Working days (the real one has only the Working
 * week). Each variant tries a different answer to "does a day show its
 * length?":
 *   A: no. A day not worked is faint like a weekend; hover says the length.
 *   B: yes, in figures: each Working day's length under its date.
 *   C: yes, in shape: each Working day's cell filled to its length, so
 *      Time off on a 4h Wednesday fills half the cell's height.
 * Clicking Time off opens its dialog: what it counts, in the variant's way.
 */
function CalendarSection({ variant, forApprover = false }: { variant: Variant; forApprover?: boolean }) {
  const [opened, setOpened] = useState<Off>();
  const format = variant === "A" ? hm : variant === "B" ? colon : spaced;
  return (
    <div className="flex flex-col gap-6 xl:flex-row">
      <div className="@container min-w-0 flex-1">
        <div className="grid grid-cols-1 gap-x-6 gap-y-5 @lg:grid-cols-2 @3xl:grid-cols-3 @5xl:grid-cols-4">
          {Array.from({ length: 12 }, (_, m) => (
            <CalendarMonth key={m} month={m} variant={variant} onOpen={setOpened} />
          ))}
        </div>
      </div>
      <aside className="flex flex-col gap-4 xl:sticky xl:top-6 xl:w-72 xl:shrink-0 xl:self-start">
        <section className="flex flex-col gap-3 rounded-xl border p-4 text-sm text-muted-foreground">
          {forApprover
            ? `Click ${worker}’s time off to open it.`
            : "Click a first and a last day on the calendar to ask for time off, or click your time off to open it."}
        </section>
        <CalendarKeyShown variant={variant} />
      </aside>
      <Dialog open={opened !== undefined} onOpenChange={(open) => !open && setOpened(undefined)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Time off</DialogTitle>
            <DialogDescription>What it is, what happened to it, and what you can do.</DialogDescription>
          </DialogHeader>
          {opened && <OffDetail off={opened} variant={variant} format={format} />}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function OffDetail({ off, variant, format }: { off: Off; variant: Variant; format: Format }) {
  const type = typeOf(off.typeId);
  const days = countDays(off);
  const cost = costOf(type, days);
  return (
    <div className="flex flex-col gap-3 text-sm">
      <p className="flex items-center gap-2 font-medium">
        <span className={cn("size-2.5 rounded-full", type.colour)} />
        {type.name} · {stateWords[off.state]}
      </p>
      <p>
        {spanText(off)}
        <span className="text-muted-foreground">
          {" · "}
          {amount(type, cost, format)}
          {!type.counts && ", not against an Entitlement"}
        </span>
      </p>
      {variant === "A" && type.unit === "hours" && <DaysSentence days={days} />}
      {variant === "A" && type.unit === "days" && (
        <span className="text-xs text-muted-foreground">
          {type.name} counts in days: each Working day is one, however long.
        </span>
      )}
      {variant === "B" && <DaysTable days={days} type={type} />}
      {variant === "C" && (
        <div className="overflow-x-auto">
          <DayColumns days={days.filter((d) => weekday(d.date) < 5 || !d.skipped)} type={type} />
        </div>
      )}
    </div>
  );
}

/** What Time off holds each half of `date`, if any. */
function heldOnDate(date: string) {
  let morning: Off | undefined;
  let afternoon: Off | undefined;
  for (const off of timeOff) {
    if (date < off.firstDay || date > off.lastDay) continue;
    const afternoonOnly = date === off.firstDay && off.startsAfternoon;
    const morningOnly = date === off.lastDay && off.endsMorning;
    if (!afternoonOnly) morning ??= off;
    if (!morningOnly) afternoon ??= off;
  }
  return { morning, afternoon };
}

const longest = h(8);

function CalendarMonth({ month, variant, onOpen }: { month: number; variant: Variant; onOpen: (off: Off) => void }) {
  const first = `2026-${String(month + 1).padStart(2, "0")}-01`;
  const days: string[] = [];
  for (let n = num(first); iso(n).slice(5, 7) === first.slice(5, 7); n++) days.push(iso(n));
  const heading = `${["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"][month]} 2026`;
  const patternStarts = patterns.some(({ from }) => from.slice(0, 7) === first.slice(0, 7));
  return (
    <section aria-label={heading} className="flex flex-col gap-1.5">
      <h2 className="flex items-baseline justify-between text-sm font-medium">
        {heading}
        {patternStarts && (
          <span className="text-[11px] font-normal text-violet-700">Working pattern changes {short(patterns.find(({ from }) => from.slice(0, 7) === first.slice(0, 7))!.from)}</span>
        )}
      </h2>
      <div aria-hidden className="grid grid-cols-7 text-center text-xs text-muted-foreground">
        {["M", "T", "W", "T", "F", "S", "S"].map((initial, index) => (
          <span key={index}>{initial}</span>
        ))}
      </div>
      <ol className="grid grid-cols-7 gap-px text-center text-xs tabular-nums">
        {days.map((date) => {
          const style = date === first ? { gridColumnStart: weekday(date) + 1 } : undefined;
          const length = lengthOn(date);
          const holiday = holidays[date];
          const notWorked = length === 0;
          const held = heldOnDate(date);
          const whole = held.morning && held.morning === held.afternoon ? held.morning : undefined;
          const label = `${dayText(date)}: ${
            holiday
              ? `${holiday} (Holiday)`
              : notWorked
                ? weekday(date) >= 5
                  ? "Weekend"
                  : "Not a Working day"
                : `Working day, ${hm(length)}`
          }${whole ? `, ${typeOf(whole.typeId).name}` : ""}${date === today ? ", today" : ""}`;
          // C draws a Working day's cell to its length; the rest draw it whole.
          const fill = variant === "C" && !notWorked && !holiday ? length / longest : 1;
          const part = (off: Off, side: "day" | "morning" | "afternoon") => {
            const type = typeOf(off.typeId);
            return (
              <span
                key={side}
                aria-hidden
                className={cn(
                  "absolute bottom-0",
                  side === "day" && "inset-x-0",
                  side === "morning" && "left-0 w-1/2",
                  side === "afternoon" && "right-0 w-1/2",
                  off.state === "awaiting" ? cn(type.colour, "border border-dashed border-foreground/40 opacity-30") : type.colour,
                )}
                style={{ height: `${fill * 100}%` }}
              />
            );
          };
          return (
            <li
              key={date}
              style={style}
              title={label}
              className={cn(
                "relative flex h-8 items-center justify-center",
                notWorked && !holiday && "text-muted-foreground/50",
                holiday && "bg-muted text-muted-foreground",
              )}
            >
              <button
                type="button"
                aria-label={label}
                onClick={() => whole && onOpen(whole)}
                className="relative flex size-full flex-col items-center justify-center rounded-sm"
              >
                {variant === "C" && !notWorked && !holiday && !held.morning && !held.afternoon && (
                  <span aria-hidden className="absolute inset-x-0 bottom-0 bg-muted/70" style={{ height: `${fill * 100}%` }} />
                )}
                {whole ? part(whole, "day") : (
                  <>
                    {held.morning && part(held.morning, "morning")}
                    {held.afternoon && part(held.afternoon, "afternoon")}
                  </>
                )}
                <span
                  className={cn(
                    "relative leading-none",
                    date === today && "rounded-full px-1.5 py-0.5 font-medium ring-2 ring-primary",
                  )}
                >
                  {Number(date.slice(8))}
                </span>
                {variant === "B" && !notWorked && !holiday && (
                  <span className="relative text-[9px] leading-none text-muted-foreground">{colon(length)}</span>
                )}
                {holiday && <span className="absolute top-0.5 right-0.5 size-1 rounded-full bg-foreground/50" />}
              </button>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

function CalendarKeyShown({ variant }: { variant: Variant }) {
  return (
    <ul className="flex flex-col gap-1.5 text-xs text-muted-foreground">
      {types.map((type) => (
        <li key={type.id} className="flex items-center gap-2">
          <span className={cn("h-3 w-4 rounded-sm", type.colour)} />
          {type.name}
        </li>
      ))}
      <li className="flex items-center gap-2">
        <span className="h-3 w-4 rounded-sm border border-dashed border-foreground/40 bg-emerald-500 opacity-30" />
        Requested: waiting for a decision
      </li>
      <li>Half days fill half a cell.</li>
      <li className="flex items-center gap-2">
        <span className="w-4 text-center text-muted-foreground/50">7</span>
        Weekend, or a day your Working pattern doesn’t work
      </li>
      <li className="flex items-center gap-2">
        <span className="relative h-3 w-4 bg-muted" />
        Holiday
      </li>
      {variant === "A" && <li>Hover a day to see how long it is.</li>}
      {variant === "B" && <li>Each Working day shows its length, hours:minutes.</li>}
      {variant === "C" && (
        <li className="flex items-center gap-2">
          <span className="flex h-4 w-4 items-end gap-px">
            <span className="h-full flex-1 bg-muted" />
            <span className="h-1/2 flex-1 bg-muted" />
          </span>
          A day fills its cell to its length: 8h full, 4h half.
        </li>
      )}
    </ul>
  );
}
