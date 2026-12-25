import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@poc/ui/components/popover";
import { cn } from "@poc/ui/lib/utils";

import { allowanceLineOf, type StripPart } from "../lib/allowance-strip";
import {
  type Balance,
  balanceRowsOf,
  cutDownYearText,
  type BalanceRows,
  leftText,
  madeUpText,
  noneYetText,
  type StandingPiece,
  yearEndText,
} from "../lib/balances";
import type { YearEnd } from "../lib/carry-overs";
import { shortDayText } from "../lib/days";
import { leaveYearDatesText } from "../lib/leave-year-names";
import {
  serviceDateText,
  serviceLineOf,
  serviceReasonText,
} from "../lib/steps-text";
import { patternToneOf } from "../lib/pattern-tones";
import {
  amountText,
  type DayUnit,
  hoursText,
  shownDays,
} from "../lib/policies";
import type { TypeBrokenLimit } from "../lib/limits";
import type { TypeRequirement } from "../lib/requirements";
import { typeColour } from "../lib/type-colours";
import { ArrivalCard, type ShownArrivalCard } from "./arrival-card";
import { BrokenLimits } from "./broken-limits";
import { FiguresBar } from "./figures-bar";
import { OccasionCard, type ShownOccasionCard } from "./occasion-card";
import { RollingCard, type ShownRollingCard } from "./rolling-card";

/**
 * A Balance as the strip draws it, with its Type's colour and its
 * Allowance across the Leave year (`allowanceStripOf`).
 */
export type ShownBalance = Balance & { colour: number; strip: StripPart[] };

/**
 * A Worker's Balances for the Leave year (or years) a page shows, a card
 * each, those of a Type side by side, wrapping on narrow
 * screens: the Type, the Leave year's dates, the days left ("N days over"
 * below nothing, or "None yet" and what's to come in a part year that gives
 * nothing), one bar split into taken, booked and awaiting a
 * decision, and the same three as numbers. With days carried over into
 * the year, or a deficit, the bar splits into a Carried over row and a
 * This year's row (ADR 0073). In the year's last three months a row
 * forecasts what its end will carry over and lapse, and once it has
 * ended says what did. Each opens to say how its Entitlement is
 * made up. Under it, the Allowance across the Leave year: a strip split
 * at each Working pattern's date, each part as wide as its share of the
 * year and as tall as its share of the Full-time week, in its pattern's
 * colour (none when full-time all year), a line that sums it up, and, where
 * its Type has Steps (ADR 0105), one of the Length of service behind the
 * Allowance and the next Step, the reason for it in how it's made up. Time's own, for My time off and a Worker's page in Team alike;
 * nothing when no Type counts. `forApprover`, under a card with days
 * carried over, it says that only an Administrator can extend an expiry
 * or give back lapsed days, so that an Approver sends the Worker to one.
 * Under Accrual, an amber line for each of their Standing `timeOff`
 * beyond what will have been earned by its last day, and `forApprover`,
 * under one awaiting a decision, in bold, that approving it is the
 * agreement to take it early. Under it, a line for each Requirement of
 * its Scheduling rules that applies (`requirements`), how it stands,
 * amber where unmet, one cut down saying why in how the Entitlement is
 * made up. Under it too, a line for each Limit of its
 * Scheduling rules a Block of theirs breaks (`brokenLimits`), amber, or
 * muted once agreed. After them, a card for each Type counted per
 * Rolling period (`rolling`), always read for today, a card for each Type
 * counted per Occasion with a row for each the Leave year shows
 * (`occasions`), then a card for each Type and Arrival it shows
 * (`arrivals`).
 */
export function BalancesStrip({
  balances,
  rolling = [],
  occasions = [],
  arrivals = [],
  timeOff = [],
  brokenLimits = [],
  requirements = [],
  today,
  forApprover = false,
  occasionActions,
  arrivalActions,
}: {
  balances: readonly ShownBalance[];
  /** Their Types counted per Rolling period, read for today. */
  rolling?: readonly ShownRollingCard[];
  /** Their Types counted per Occasion, with those the Leave year shows. */
  occasions?: readonly ShownOccasionCard[];
  arrivals?: readonly ShownArrivalCard[];
  /** Their Standing Time off in the Leave year. */
  timeOff?: readonly StandingPiece[];
  /** The Limits of their Types' Scheduling rules their Blocks break. */
  brokenLimits?: readonly Pick<
    TypeBrokenLimit,
    "typeId" | "line" | "agreed" | "firstDay" | "lastDay"
  >[];
  /** The Requirements of their Types' Scheduling rules that apply. */
  requirements?: readonly Pick<
    TypeRequirement,
    "typeId" | "onCardFrom" | "line" | "state" | "madeUp"
  >[];
  today: string;
  forApprover?: boolean;
  /** What may be done from the row of the Occasion with an id, under it. */
  occasionActions?: (occasionId: string) => React.ReactNode;
  /** What may be done from an Arrival's card, under it. */
  arrivalActions?: (card: ShownArrivalCard) => React.ReactNode;
}) {
  if (
    balances.length + rolling.length + occasions.length + arrivals.length ===
    0
  ) {
    return null;
  }
  return (
    <section aria-label="Balances">
      <ul className="flex flex-wrap gap-x-10 gap-y-4">
        {besideTheirType(balances).map((balance) => (
          <li
            key={`${balance.type.id} ${balance.bounds.start}`}
            className="w-80"
          >
            <BalanceCard
              balance={balance}
              timeOff={timeOff}
              today={today}
              forApprover={forApprover}
              requirements={requirements.filter(
                ({ typeId, onCardFrom }) =>
                  typeId === balance.type.id &&
                  onCardFrom === balance.bounds.start,
              )}
            />
            <BrokenLimits
              label={`${balance.type.name}’s Limits`}
              limits={brokenLimits.filter(
                ({ typeId, firstDay, lastDay }) =>
                  typeId === balance.type.id &&
                  firstDay <= balance.bounds.end &&
                  lastDay >= balance.bounds.start,
              )}
            />
          </li>
        ))}
        {rolling.map((card) => (
          <RollingCard key={card.typeId} card={card} />
        ))}
        {occasions.map((card) => (
          <OccasionCard
            key={card.typeId}
            card={card}
            actions={occasionActions}
          />
        ))}
        {arrivals.map((card) => (
          <ArrivalCard key={`${card.arrivalId} ${card.typeId}`} card={card}>
            {arrivalActions?.(card)}
          </ArrivalCard>
        ))}
      </ul>
    </section>
  );
}

/**
 * `balances` with those of a Type side by side, in date order, where two
 * Leave years share a page (ADR 0106).
 */
const besideTheirType = (balances: readonly ShownBalance[]) => {
  const order = [...new Set(balances.map(({ type }) => type.id))];
  return [...balances].sort(
    (a, b) => order.indexOf(a.type.id) - order.indexOf(b.type.id),
  );
};

/** One Balance, opening to how its Entitlement is made up. */
function BalanceCard({
  balance,
  timeOff,
  today,
  forApprover,
  requirements,
}: {
  balance: ShownBalance;
  timeOff: readonly StandingPiece[];
  today: string;
  forApprover: boolean;
  requirements: readonly Pick<TypeRequirement, "line" | "state" | "madeUp">[];
}) {
  const { type, bounds, entitlement, taken, booked, awaiting, left, unit } =
    balance;
  const { noneYet } = balance;
  /** A figure as the card says it: a number of days, or hours and minutes. */
  const figure = (amount: number) =>
    unit === "hours" ? hoursText(amount) : shownDays(amount);
  const colour = typeColour(balance.colour);
  const { allowance, service } = entitlement;
  const line = service && serviceLineOf(service, allowance, unit);
  const countsFrom = service && serviceDateText(service);
  const [gives, ...rest] = madeUpText(type.name, entitlement, unit, balance);
  const rows = balanceRowsOf(balance, today, timeOff);
  const split =
    rows.carried.length > 0 ||
    rows.outlasting.length > 0 ||
    rows.thisYears.deficit;
  return (
    <>
      <Popover>
        <PopoverTrigger asChild>
          <button
            type="button"
            className="flex w-full flex-col gap-1.5 rounded-md p-1 text-left hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          >
            <span className="flex items-baseline justify-between gap-2 text-sm">
              <span className="flex items-center gap-2 font-medium">
                <span
                  aria-hidden
                  className={cn("size-2.5 shrink-0 rounded-full", colour.solid)}
                />
                <span>{type.name}</span>
              </span>
              <span className="text-xs text-muted-foreground">
                {unit === "hours" ? "in hours" : "in days"}
              </span>
            </span>
            <span className="tabular-nums">
              <strong
                className={cn(
                  "text-2xl font-semibold",
                  left < 0 && "text-destructive",
                )}
              >
                {noneYet && left === 0 ? "None yet" : leftText(left, unit)}
              </strong>
              {noneYet && (
                <span className="text-sm text-muted-foreground">
                  {" "}
                  <span>{noneYetText(noneYet, unit)}</span>
                </span>
              )}
              {left >= 0 && !noneYet && (
                <span className="text-sm text-muted-foreground">
                  {" "}
                  <span>of {amountText(entitlement.days, unit)}</span>
                </span>
              )}
            </span>
            <span className="text-xs text-muted-foreground">
              {leaveYearDatesText(bounds)}
            </span>
            {split ? (
              <SplitRows balance={balance} rows={rows} />
            ) : (
              <EarnedTick tick={rows.accrual?.tick}>
                <FiguresBar
                  figures={balance}
                  of={entitlement.days}
                  colour={balance.colour}
                />
              </EarnedTick>
            )}
            <span className="text-xs text-muted-foreground">
              {figure(taken)} taken · {figure(booked)} booked ·{" "}
              {figure(awaiting)} awaiting a decision
            </span>
            {rows.accrual && (
              <span className="text-xs tabular-nums">{rows.accrual.line}</span>
            )}
            {balance.yearEnd && (
              <YearEndRow yearEnd={balance.yearEnd} unit={balance.unit} />
            )}
          </button>
        </PopoverTrigger>
        <PopoverContent align="start" className="gap-2">
          <p className="font-medium">How this Entitlement is made up</p>
          {[
            gives!,
            ...(service
              ? [
                  serviceReasonText({
                    service,
                    allowance,
                    unit,
                    yearStart: bounds.start,
                    today,
                    forApprover,
                  }),
                ]
              : []),
            ...(countsFrom ? [countsFrom] : []),
            ...rest,
            ...requirements.flatMap(({ madeUp }) => (madeUp ? [madeUp] : [])),
          ].map((sentence) => (
            <p key={sentence}>{sentence}</p>
          ))}
          <p>
            That’s an Entitlement of{" "}
            <strong>{amountText(entitlement.days, unit)}</strong> from{" "}
            {shortDayText(bounds.start)} to {shortDayText(bounds.end)}.
          </p>
        </PopoverContent>
      </Popover>
      {balance.cutFrom && (
        <p className="mb-1 px-1 text-xs text-muted-foreground">
          {cutDownYearText(bounds.start, forApprover)}
        </p>
      )}
      <div className="flex flex-col gap-1 px-1">
        {balance.strip.length > 0 && <AllowanceStrip parts={balance.strip} />}
        <p className="text-xs text-muted-foreground">
          {allowanceLineOf(entitlement, unit)}
        </p>
        {line && (
          <p className="text-xs">
            {line.now}
            {line.next && (
              <span className="text-muted-foreground">
                {" "}
                · <span className="whitespace-nowrap">{line.next}</span>
              </span>
            )}
          </p>
        )}
      </div>
      {requirements.length > 0 && (
        <ul
          aria-label={`${type.name}’s Requirements`}
          className="mt-1 flex flex-col gap-0.5 px-1 text-xs"
        >
          {requirements.map(({ line, state }) => (
            <li
              key={line}
              className={cn(
                state === "unmet" &&
                  "font-medium text-amber-700 dark:text-amber-400",
              )}
            >
              {line}
            </li>
          ))}
        </ul>
      )}
      {rows.beyondEarned && (
        <ul
          aria-label="Beyond what will have been earned"
          className="mt-1 flex flex-col gap-0.5 px-1 text-xs font-medium text-amber-700 dark:text-amber-400"
        >
          {rows.beyondEarned.map(({ line, awaiting }) => (
            <li key={line}>
              {line}
              {forApprover && awaiting && (
                <strong className="font-bold">
                  {" "}
                  · approving it is the agreement to take it early
                </strong>
              )}
            </li>
          ))}
        </ul>
      )}
      {forApprover && rows.carried.length > 0 && (
        <p className="mt-1 px-1 text-xs text-muted-foreground">
          Only an Administrator can extend an expiry or give back lapsed days.
        </p>
      )}
    </>
  );
}

/**
 * The Allowance across the Leave year: each part placed at its date, as
 * wide as its share of the year, filled as high as its share of the
 * Full-time week in its pattern's colour (muted with none), its label
 * under it.
 */
function AllowanceStrip({ parts }: { parts: readonly StripPart[] }) {
  const label = "Your Allowance across the Leave year";
  return (
    <div className="mt-1 flex flex-col gap-1">
      <p className="text-xs font-medium">{label}</p>
      <ol aria-label={label} className="flex items-start gap-px">
        {parts.map((part, index) => (
          <li
            key={part.from}
            className="flex min-w-0 flex-col gap-1"
            style={{
              width: `${part.width * 100}%`,
              ...(index === 0 && part.offset > 0
                ? { marginLeft: `${part.offset * 100}%` }
                : {}),
            }}
          >
            <span
              aria-hidden
              className="flex h-6 flex-col justify-end bg-muted"
            >
              <span
                data-part="share"
                className={cn(
                  part.tone === null
                    ? "bg-muted-foreground/40"
                    : patternToneOf(part.tone).dot,
                  "opacity-60",
                )}
                style={{ height: `${part.height * 100}%` }}
              />
            </span>
            <span className="text-[11px] leading-tight text-muted-foreground">
              {part.label}
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}

/** Where today's earned figure falls on the bar. The line below says it in words. */
function EarnedTick({
  tick,
  children,
}: {
  tick: number | undefined;
  children: React.ReactNode;
}) {
  if (tick === undefined) return children;
  return (
    <span className="relative">
      {children}
      <span
        aria-hidden
        data-part="earned"
        className="absolute -top-1 -bottom-1 w-0.5 -translate-x-1/2 bg-foreground"
        style={{ left: `${tick * 100}%` }}
      />
    </span>
  );
}

/**
 * A Balance split into its pots: a Carried over row for days carried into
 * the year, each with its bar, what's left of it and its date, amber while
 * some are unused before it, then This year's row, saying a deficit
 * carried where there is one.
 */
function SplitRows({
  balance,
  rows,
}: {
  balance: ShownBalance;
  rows: BalanceRows;
}) {
  const colour = typeColour(balance.colour);
  const { thisYears } = rows;
  return (
    <>
      {rows.carried.map((row, index) => (
        <Row
          key={index}
          label={row.label}
          detail={row.date}
          warn={row.warn}
          figure={`${row.left} of ${row.days} left`}
        >
          <PotBar
            used={row.days - row.left}
            left={row.left}
            className={colour.solid}
          />
        </Row>
      ))}
      <Row
        label="This year’s"
        detail={thisYears.deficit}
        figure={`${thisYears.left} of ${thisYears.days} left`}
      >
        <EarnedTick tick={rows.accrual?.tick}>
          <PotBar
            used={thisYears.days - thisYears.left}
            left={thisYears.left}
            className={colour.solid}
          />
        </EarnedTick>
      </Row>
      {rows.outlasting.map((row, index) => (
        <Row
          key={`outlasting-${index}`}
          label={row.label}
          detail={row.date}
          warn={row.warn}
          figure={`${row.left} of ${row.days} left`}
        >
          <PotBar
            used={row.days - row.left}
            left={row.left}
            className={colour.solid}
          />
        </Row>
      ))}
    </>
  );
}

/**
 * What the year's end does to a Balance, in a row: a forecast, as the
 * Policy stands, or, once ended, what did.
 */
function YearEndRow({ yearEnd, unit }: { yearEnd: YearEnd; unit: DayUnit }) {
  const { when, what, detail } = yearEndText(yearEnd, unit);
  return (
    <span className="text-xs">
      <span className="font-medium">{when}</span> <span>{what}</span>
      {detail && (
        <>
          {" "}
          <span className="text-muted-foreground">{detail}</span>
        </>
      )}
    </span>
  );
}

/** One row of a split card: its label, its detail, its figure and bar. */
function Row({
  label,
  detail,
  warn = false,
  figure,
  children,
}: {
  label: string;
  detail?: string | undefined;
  warn?: boolean;
  figure: string;
  children: React.ReactNode;
}) {
  return (
    <span className="flex flex-col gap-1">
      <span className="flex items-baseline justify-between gap-2 text-xs">
        <span>
          <span className="font-medium">{label}</span>
          {detail && (
            <>
              {" "}
              <span
                className={
                  warn
                    ? "font-medium text-amber-700 dark:text-amber-400"
                    : "text-muted-foreground"
                }
              >
                {detail}
              </span>
            </>
          )}
        </span>
        <span className="shrink-0 text-muted-foreground">{figure}</span>
      </span>
      {children}
    </span>
  );
}

/** A pot's bar: what's used of it solid, what's left of it pale. */
function PotBar({
  used,
  left,
  className,
}: {
  used: number;
  left: number;
  className: string;
}) {
  const whole = Math.max(0, used) + Math.max(0, left);
  const width = (days: number) =>
    whole === 0 ? "0%" : `${(Math.max(0, days) / whole) * 100}%`;
  return (
    <span
      aria-hidden
      className="flex h-2 overflow-hidden rounded-full bg-muted"
    >
      <span className={className} style={{ width: width(used) }} />
      <span
        className={cn(className, "opacity-30")}
        style={{ width: width(left) }}
      />
    </span>
  );
}
