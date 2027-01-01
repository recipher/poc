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
import { type LeaveYearUnit, unitWord } from "../lib/policies";
import { rollingLengthText } from "../lib/rolling-setting";
import { categoryColour } from "../lib/type-colours";
import { countedText } from "../lib/units";
import { FiguresBar } from "./figures-bar";

export type ShownRollingCard = RollingCardFigures & { colour: number };

const mostShown = 3;

export function RollingCard({ card }: { card: ShownRollingCard }) {
  const { unit, left } = card;
  const colour = categoryColour(card.colour);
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
          in {unitWord(unit)}
        </span>
      </span>
      <span className="tabular-nums">
        <strong
          className={cn(
            "text-2xl font-semibold",
            left < 0 && "text-warning-text",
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
  unit: LeaveYearUnit;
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
            <td className={cn("text-right", left < 0 && "text-warning-text")}>
              {rollingLeftText(left, unit)}
            </td>
            <td className="pl-3 text-muted-foreground">{why}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
