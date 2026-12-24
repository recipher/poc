import { cn } from "@poc/ui/lib/utils";

import { shortDayText } from "../lib/days";
import {
  type RollingCard as RollingCardFigures,
  type RollingChange,
  rollingChangeText,
  rollingLeftText,
} from "../lib/rolling-periods";
import type { DayUnit } from "../lib/policies";
import { typeColour } from "../lib/type-colours";
import { countedText } from "../lib/units";
import { FiguresBar } from "./figures-bar";

/** A Rolling period's card as the strip draws it, with its Type's colour. */
export type ShownRollingCard = RollingCardFigures & { colour: number };

/** The changes shown before the rest are folded. */
const mostShown = 3;

/**
 * One Type counted per Rolling period, beside the Balance cards and laid
 * out as one (ADR 0103), but always read for today, whichever Leave year
 * is on screen: what's left ("N over" below nothing) in any so many months
 * or weeks, one bar split into taken, booked and awaiting a decision, the
 * same three in words, and when that changes: the first three dates with
 * what's left from each and why, the rest folded.
 */
export function RollingCard({ card }: { card: ShownRollingCard }) {
  const { unit, left, changes } = card;
  const colour = typeColour(card.colour);
  const rest = changes.slice(mostShown);
  return (
    <li
      aria-label={card.typeName}
      className="flex w-80 flex-col gap-1.5 p-1 text-sm"
    >
      <span className="flex items-baseline justify-between gap-2">
        <span className="flex items-center gap-2 font-medium">
          <span
            aria-hidden
            className={cn("size-2.5 shrink-0 rounded-full", colour.solid)}
          />
          <span>{card.typeName}</span>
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
          {rollingLeftText(left, unit)}
        </strong>
        {left >= 0 && (
          <span className="text-muted-foreground">
            {" "}
            of {countedText(card.entitlement, unit)}
          </span>
        )}
      </span>
      <span className="text-xs text-muted-foreground">
        Today, in any {card.length}
      </span>
      <FiguresBar figures={card} of={card.entitlement} colour={card.colour} />
      <span className="text-xs text-muted-foreground">
        {countedText(card.taken, unit)} taken · {countedText(card.booked, unit)}{" "}
        booked · {countedText(card.awaiting, unit)} awaiting a decision
      </span>
      {changes.length > 0 && (
        <Changes
          caption="When that changes"
          changes={changes.slice(0, mostShown)}
          unit={unit}
        />
      )}
      {rest.length > 0 && (
        <details className="text-xs">
          <summary className="cursor-pointer text-muted-foreground">
            and {rest.length} more
          </summary>
          <Changes changes={rest} unit={unit} />
        </details>
      )}
    </li>
  );
}

/** Dates the figure changes, each with what's left from it and why. */
function Changes({
  caption,
  changes,
  unit,
}: {
  caption?: string;
  changes: readonly RollingChange[];
  unit: DayUnit;
}) {
  return (
    <table className="w-full text-xs tabular-nums">
      <caption
        className={cn(
          "text-left font-medium",
          caption === undefined && "sr-only",
        )}
      >
        {caption ?? "Later changes"}
      </caption>
      <tbody>
        {changes.map((change) => (
          <tr key={change.on}>
            <th scope="row" className="py-0.5 pr-3 text-left font-normal">
              {shortDayText(change.on)}
            </th>
            <td
              className={cn(
                "text-right",
                change.left < 0 && "text-destructive",
              )}
            >
              {rollingLeftText(change.left, unit)}
            </td>
            <td className="pl-3 text-muted-foreground">
              {rollingChangeText(change, unit)}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
