import {
  ArrowRightIcon,
  ExclamationTriangleIcon,
} from "@heroicons/react/16/solid";
import { CountryAndRegion } from "@poc/ui/components/country-and-region";
import { cn } from "@poc/ui/lib/utils";
import { useId, type ComponentProps, type ReactNode } from "react";

import { partyNames, type Party } from "../lib/milestone-sets";
import { statusTone } from "../lib/schedules/status";
import {
  chipLooks,
  ghostLook,
  partyColours,
  type CalendarCycle,
  type CalendarParty,
  type DayHoliday,
  type DayMilestone,
} from "../lib/schedules/calendar";

export function PartyToggles({
  parties,
  hidden,
  onToggle,
}: {
  parties: readonly CalendarParty[];
  hidden: ReadonlySet<Party>;
  onToggle: (party: Party) => void;
}) {
  const label = useId();
  return (
    <div
      role="group"
      aria-labelledby={label}
      className="flex items-baseline gap-2 text-xs"
    >
      {/* The title keeps its own column, so Parties that wrap line up
          under each other, not under it. */}
      <span id={label} className="shrink-0 text-muted-foreground">
        Holidays of
      </span>
      <div className="flex flex-wrap items-center gap-2">
        {parties.map(({ party, name, country, region }) => (
          <button
            key={party}
            type="button"
            aria-pressed={!hidden.has(party)}
            onClick={() => onToggle(party)}
            className={cn(
              // The flag a little smaller than CountryAndRegion's own, to sit
              // in a toggle this size.
              "flex cursor-pointer items-center gap-1.5 rounded-full border px-2 py-0.5 hover:bg-muted [&_[data-slot=country-and-region]]:gap-1.5 [&_[data-slot=country-and-region]>:first-child]:h-3",
              hidden.has(party) && "opacity-50",
            )}
          >
            <PartyRing party={party} />
            <span className="font-medium">{partyNames[party]}</span>
            <span className="text-muted-foreground">{name}</span>
            <CountryAndRegion country={country} region={region} />
          </button>
        ))}
      </div>
    </div>
  );
}

function PartyRing({ party }: { party: Party }) {
  return (
    <span
      aria-hidden
      className={cn(
        "inline-block size-2 shrink-0 rounded-full border-2",
        partyColours[party].ring,
      )}
    />
  );
}

export function PartyRings({ parties }: { parties: readonly Party[] }) {
  return (
    <span aria-hidden className="inline-flex shrink-0 gap-0.5">
      {parties.map((party) => (
        <PartyRing key={party} party={party} />
      ))}
    </span>
  );
}

/**
 * The line along the top of a day with Holidays or Closures, split between
 * the Parties keeping them. The day must be `relative`.
 */
export function HolidayLine({ holidays }: { holidays: readonly DayHoliday[] }) {
  const keeping = [...new Set(holidays.flatMap(({ parties }) => parties))];
  if (keeping.length === 0) return null;
  return (
    <span aria-hidden className="absolute inset-x-0 top-0 flex h-0.5 gap-px">
      {keeping.map((party) => (
        <span
          key={party}
          data-keeping={party}
          className={cn("flex-1", partyColours[party].line)}
        />
      ))}
    </span>
  );
}

/**
 * A Milestone's chip, tinted by its Schedule's status, with its Cycle as an
 * edge along its left. The edge is outside the tint, so that its outer side is
 * seen against the page. The Live date a Draft moves has neither.
 */
export function ScheduleChip({
  milestone: { period, date, ghost },
  className,
  children,
  ...props
}: ComponentProps<"button"> & { milestone: DayMilestone }) {
  return (
    <button
      type="button"
      className={cn(
        "flex w-full min-w-0 cursor-pointer text-left",
        period.unchosen && "opacity-50",
      )}
      {...props}
    >
      {!ghost && (
        <span
          aria-hidden
          data-swatch
          className={cn("w-1 shrink-0 rounded-l-sm", period.cycle.swatch)}
        />
      )}
      <span
        className={cn(
          "flex min-w-0 flex-1 rounded-r border",
          ghost
            ? cn("rounded-l", ghostLook)
            : cn("border-l-0", chipLooks[statusTone(period.status)]),
          date.payDate && !ghost && "font-semibold",
          className,
        )}
      >
        {children}
      </span>
    </button>
  );
}

export function CalendarKey() {
  return (
    <ul
      aria-label="Key"
      className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground"
    >
      <KeyItem label="Live">
        <KeyChip className={chipLooks.success} />
      </KeyItem>
      <KeyItem label="Draft">
        <KeyChip className={chipLooks.progress} />
      </KeyItem>
      <KeyItem label="Out of date">
        <KeyChip className={chipLooks.critical} />
      </KeyItem>
      <KeyItem label="Live date a Draft moves">
        <KeyChip className={ghostLook} />
      </KeyItem>
      <KeyItem label="Moved off a non-working day">
        <MovedMark />
      </KeyItem>
      <KeyItem label="Dates from more than one Cycle">
        <ClashMark />
      </KeyItem>
      <KeyItem label="Closure">
        <KeyChip className="day-closure" />
      </KeyItem>
    </ul>
  );
}

function KeyItem({ label, children }: { label: string; children: ReactNode }) {
  return (
    <li className="flex items-center gap-1">
      {children}
      {label}
    </li>
  );
}

const KeyChip = ({ className }: { className?: string }) => (
  <span
    aria-hidden
    className={cn("inline-block h-3 w-4 rounded-sm border", className)}
  />
);

/** A Cycle's upright bar, beside its name. On a chip it's the chip's edge. */
export function CycleSwatch({ cycle }: { cycle: CalendarCycle }) {
  return (
    <span
      aria-hidden
      data-swatch
      className={cn("inline-block h-3.5 w-1 shrink-0 rounded-sm", cycle.swatch)}
    />
  );
}

/** On a date moved off a non-working day, in the colour of its text. */
export function MovedMark({ className }: { className?: string }) {
  return (
    <ArrowRightIcon
      aria-hidden
      data-moved
      className={cn("size-3 shrink-0 opacity-70", className)}
    />
  );
}

export function ClashMark({ className }: { className?: string }) {
  return (
    <ExclamationTriangleIcon
      aria-hidden
      data-clash-mark
      className={cn("size-3 shrink-0 text-warning-mark", className)}
    />
  );
}
