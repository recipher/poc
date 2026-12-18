// What the Schedules calendars draw alike: the Pay group's Parties'
// "Holidays of" toggles, their dots, and the key to the chips' looks. The
// Month and Year views both use them.
import { ExclamationTriangleIcon } from "@heroicons/react/16/solid";
import { CountryAndRegion } from "@poc/ui/components/country-and-region";
import { cn } from "@poc/ui/lib/utils";
import { useId } from "react";

import { partyNames, type Party } from "../lib/milestone-sets";
import {
  partyColours,
  tones,
  type CalendarCycle,
  type CalendarParty,
} from "../lib/schedules/calendar";

/**
 * "Holidays of" each Party, with its colour, role, name, Country and
 * Region, as a toggle: one off hides its Holidays.
 */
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
              "flex cursor-pointer items-center gap-1.5 rounded-full border px-2 py-0.5 [&_[data-slot=country-and-region]]:gap-1.5 [&_[data-slot=country-and-region]>:first-child]:h-3",
              hidden.has(party) ? "opacity-50" : partyColours[party].soft,
            )}
          >
            <span
              aria-hidden
              className={cn("size-2 rounded-full", partyColours[party].dot)}
            />
            <span className="font-medium">{partyNames[party]}</span>
            <span className="text-muted-foreground">{name}</span>
            <CountryAndRegion country={country} region={region} />
          </button>
        ))}
      </div>
    </div>
  );
}

/** Dots in the colours of the Parties keeping a Holiday. */
export function PartyDots({ parties }: { parties: readonly Party[] }) {
  return (
    <span aria-hidden className="inline-flex shrink-0 gap-0.5">
      {parties.map((party) => (
        <span
          key={party}
          className={cn(
            "inline-block size-1.5 rounded-full",
            partyColours[party].dot,
          )}
        />
      ))}
    </span>
  );
}

/** What the chips' looks mean. */
export function CalendarKey() {
  return (
    <p className="flex flex-wrap items-center gap-4 text-xs text-muted-foreground">
      {(
        [
          ["live", "Live"],
          ["draft", "Draft"],
          ["out-of-date", "Out of date"],
        ] as const
      ).map(([tone, label]) => (
        <span key={tone} className="flex items-center gap-1">
          <span
            aria-hidden
            className={cn(
              "inline-block h-3 w-4 rounded-sm border",
              tones[tone].chip,
            )}
          />
          {label}
        </span>
      ))}
      <span className="flex items-center gap-1">
        <span
          aria-hidden
          className="inline-block h-3 w-4 rounded-sm border border-dashed border-muted-foreground/50"
        />
        Live date a draft moves
      </span>
      <span className="flex items-center gap-1">
        <span
          aria-hidden
          className="inline-block size-1.5 rounded-full bg-sky-500"
        />
        Moved off a non-working day
      </span>
    </p>
  );
}

/** A Cycle's swatch, labelling its Schedules. */
export function CycleSwatch({
  cycle,
  className,
}: {
  cycle: CalendarCycle;
  className?: string;
}) {
  return (
    <span
      aria-hidden
      data-swatch
      className={cn(
        "inline-block size-2 shrink-0 rounded-full",
        cycle.swatch,
        className,
      )}
    />
  );
}

/** The warning marker on a chip whose day has dates from more than one Cycle. */
export function ClashMark({ className }: { className?: string }) {
  return (
    <ExclamationTriangleIcon
      aria-hidden
      data-clash-mark
      className={cn("size-3 shrink-0 text-amber-600", className)}
    />
  );
}
