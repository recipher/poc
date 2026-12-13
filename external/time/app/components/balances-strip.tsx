import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@poc/ui/components/popover";
import { cn } from "@poc/ui/lib/utils";

import { type Balance, leftText, madeUpText } from "../lib/balances";
import { shortDayText } from "../lib/days";
import { daysText } from "../lib/policies";
import { typeColour } from "../lib/type-colours";

/** A Balance as the strip draws it, with its Type's colour. */
export type ShownBalance = Balance & { colour: number };

/**
 * A Worker's Balances for one Leave year, a card each, wrapping on narrow
 * screens: the Type, the Leave year's dates, the days left ("N days over"
 * below nothing), one bar split into taken, booked and awaiting a
 * decision, and the same three as numbers. Each opens to say how its
 * Entitlement is made up. Time's own, for My time off and a Worker's page in
 * Team alike; nothing when no Type counts.
 */
export function BalancesStrip({
  balances,
}: {
  balances: readonly ShownBalance[];
}) {
  if (balances.length === 0) return null;
  return (
    <section aria-label="Balances">
      <ul className="flex flex-wrap gap-x-10 gap-y-4">
        {balances.map((balance) => (
          <li key={balance.type.id} className="w-64">
            <BalanceCard balance={balance} />
          </li>
        ))}
      </ul>
    </section>
  );
}

/** One Balance, opening to how its Entitlement is made up. */
function BalanceCard({ balance }: { balance: ShownBalance }) {
  const { type, bounds, entitlement, taken, booked, awaiting, left } = balance;
  const colour = typeColour(balance.colour);
  return (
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
            <span className="text-right">
              <strong
                className={cn("font-semibold", left < 0 && "text-destructive")}
              >
                {leftText(left)}
              </strong>
              {left >= 0 && (
                <span className="text-muted-foreground">
                  {" "}
                  <span>of {daysText(entitlement.days)}</span>
                </span>
              )}
            </span>
          </span>
          <span className="text-xs text-muted-foreground">
            {shortDayText(bounds.start)} – {shortDayText(bounds.end)}
          </span>
          <BalanceBar balance={balance} />
          <span className="text-xs text-muted-foreground">
            {taken} taken · {booked} booked · {awaiting} awaiting a decision
          </span>
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="gap-2">
        <p className="font-medium">How this Entitlement is made up</p>
        {madeUpText(type.name, entitlement).map((sentence) => (
          <p key={sentence}>{sentence}</p>
        ))}
        <p>
          That’s an Entitlement of <strong>{daysText(entitlement.days)}</strong>{" "}
          from {shortDayText(bounds.start)} to {shortDayText(bounds.end)}.
        </p>
      </PopoverContent>
    </Popover>
  );
}

/**
 * One bar for a Balance: taken solid, booked paler, awaiting a decision
 * striped, each a share of the Entitlement, or of all three when they come
 * to more.
 */
function BalanceBar({ balance }: { balance: ShownBalance }) {
  const { taken, booked, awaiting, entitlement } = balance;
  const whole = Math.max(entitlement.days, taken + booked + awaiting);
  const width = (days: number) =>
    whole === 0 ? "0%" : `${(days / whole) * 100}%`;
  const colour = typeColour(balance.colour);
  return (
    <span
      aria-hidden
      className="flex h-2 overflow-hidden rounded-full bg-muted"
    >
      <span className={colour.solid} style={{ width: width(taken) }} />
      <span
        className={cn(colour.solid, "opacity-60")}
        style={{ width: width(booked) }}
      />
      <span
        className="bg-[repeating-linear-gradient(135deg,var(--color-amber-500)_0_3px,transparent_3px_6px)]"
        style={{ width: width(awaiting) }}
      />
    </span>
  );
}
