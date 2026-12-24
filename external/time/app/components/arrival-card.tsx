import { cn } from "@poc/ui/lib/utils";

import type { ArrivalCard as ArrivalCardFigures } from "../lib/arrivals";
import { typeColour } from "../lib/type-colours";
import { FiguresBar } from "./figures-bar";

/** An Arrival's card as the strip draws it, with its Type's name and colour. */
export type ShownArrivalCard = ArrivalCardFigures & {
  typeName: string;
  colour: number;
};

/**
 * One Type of one Arrival, beside the Balance cards (ADR 0083): the Type,
 * what's left of what the Arrival fixed ("N over" below nothing, "N
 * lapsed" once the Window has ended, "No limit but the Window" with no
 * Allowance), the Arrival and the last day to take it, one bar split into
 * taken, booked and awaiting a decision, the same three in words, each
 * Adjustment with its reason ("Extended by 6 weeks: “…”."), and a warning
 * of Blocks past the most. A list item, named by its Type and
 * Arrival, for the strip's list, with what may be done from it
 * (`children`) last.
 */
export function ArrivalCard({
  card,
  children,
}: {
  card: ShownArrivalCard;
  children?: React.ReactNode;
}) {
  const colour = typeColour(card.colour);
  const negative = card.left !== null && card.left < 0;
  return (
    <li
      aria-label={`${card.typeName}, ${card.arrival}`}
      className="flex w-64 flex-col gap-1.5 p-1 text-sm"
    >
      <span className="flex items-baseline justify-between gap-2">
        <span className="flex items-center gap-2 font-medium">
          <span
            aria-hidden
            className={cn("size-2.5 shrink-0 rounded-full", colour.solid)}
          />
          <span>{card.typeName}</span>
        </span>
        <span className="text-right">
          <strong
            className={cn(
              "font-semibold",
              negative && "text-destructive",
              card.left === null && "font-normal",
            )}
          >
            {card.figure}
          </strong>
          {card.of && <span className="text-muted-foreground"> {card.of}</span>}
        </span>
      </span>
      <span className="text-xs text-muted-foreground">{card.when}</span>
      <FiguresBar figures={card} of={card.allowance} colour={card.colour} />
      <span className="text-xs text-muted-foreground">{card.split}</span>
      {card.adjusted.map((sentence, index) => (
        <span key={index} className="text-xs text-muted-foreground">
          {sentence}
        </span>
      ))}
      {card.warning && (
        <span className="text-xs font-medium text-amber-700 dark:text-amber-400">
          {card.warning}
        </span>
      )}
      {children}
    </li>
  );
}
