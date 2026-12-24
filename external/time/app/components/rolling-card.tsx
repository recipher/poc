import { cn } from "@poc/ui/lib/utils";

import { shortDayText } from "../lib/days";
import {
  noneOpenText,
  onePeriodText,
  periodDatesText,
  type RollingCard as RollingCardFigures,
  rollingChangeText,
  rollingLeftText,
} from "../lib/rolling-periods";
import type { DayUnit } from "../lib/policies";
import { rollingLengthText } from "../lib/rolling-setting";
import { typeColour } from "../lib/type-colours";
import { countedText } from "../lib/units";
import { FiguresBar } from "./figures-bar";

/** A Rolling period's card as the strip draws it, with its Type's colour. */
export type ShownRollingCard = RollingCardFigures & { colour: number };

/** The dates shown before the rest are folded. */
const mostShown = 3;

/**
 * One Type counted per Rolling period, beside the Balance cards and laid
 * out as one (ADR 0103), but always read for today, whichever Leave year
 * is on screen: what's left ("N over" below nothing) in any so many months
 * or weeks, one bar split into taken, booked and awaiting a decision, the
 * same three in words, and when that changes: the first three dates with
 * what's left from each and why, the rest folded. One running forward
 * gives the open period's dates, or says that one starts with the first
 * day taken, then any later period booked leave opens, each with its own
 * figure.
 */
export function RollingCard({ card }: { card: ShownRollingCard }) {
  const { unit, left } = card;
  const colour = typeColour(card.colour);
  const { caption, dates } = datesOf(card);
  const rest = dates.slice(mostShown);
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
        {card.runs === "backward"
          ? `Today, in any ${rollingLengthText(card.length)}`
          : card.period
            ? periodDatesText(card.period)
            : noneOpenText(card.length)}
      </span>
      <FiguresBar figures={card} of={card.entitlement} colour={card.colour} />
      <span className="text-xs text-muted-foreground">
        {countedText(card.taken, unit)} taken · {countedText(card.booked, unit)}{" "}
        booked · {countedText(card.awaiting, unit)} awaiting a decision
      </span>
      {card.adjusted.map((text, index) => (
        <span key={index} className="text-xs text-muted-foreground">
          {text}
        </span>
      ))}
      {dates.length > 0 && (
        <Dates
          caption={caption}
          dates={dates.slice(0, mostShown)}
          unit={unit}
        />
      )}
      {rest.length > 0 && (
        <details className="text-xs">
          <summary className="cursor-pointer text-muted-foreground">
            and {rest.length} more
          </summary>
          <Dates dates={rest} unit={unit} />
        </details>
      )}
    </li>
  );
}

/** A date the card lists: what's left from it, and why. */
interface CardDate {
  on: string;
  left: number;
  why: string;
}

/** The dates `card` lists under its figures, and what they are. */
const datesOf = (
  card: ShownRollingCard,
): { caption: string; dates: CardDate[] } =>
  card.runs === "backward"
    ? {
        caption: "When that changes",
        dates: card.changes.map((change) => ({
          ...change,
          why: rollingChangeText(change, card.unit),
        })),
      }
    : {
        caption: "After that",
        dates: card.later.map(({ start, left }) => ({
          on: start,
          left,
          why: `a new ${onePeriodText(card.length)}`,
        })),
      };

/** `dates`, each with what's left from it and why. */
function Dates({
  caption,
  dates,
  unit,
}: {
  caption?: string;
  dates: readonly CardDate[];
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
        {caption ?? "Later dates"}
      </caption>
      <tbody>
        {dates.map(({ on, left, why }) => (
          <tr key={on}>
            <th scope="row" className="py-0.5 pr-3 text-left font-normal">
              {shortDayText(on)}
            </th>
            <td className={cn("text-right", left < 0 && "text-destructive")}>
              {rollingLeftText(left, unit)}
            </td>
            <td className="pl-3 text-muted-foreground">{why}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
