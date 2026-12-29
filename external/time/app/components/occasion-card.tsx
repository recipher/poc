import { cn } from "@poc/ui/lib/utils";

import { shortDayText } from "../lib/days";
import {
  deadlineRowText,
  type OccasionCard as OccasionCardFigures,
  occasionLeftText,
  type OccasionRow,
} from "../lib/occasion-figures";
import { occasionTotalsText, whatForText } from "../lib/occasions";
import { typeColour } from "../lib/type-colours";
import { FiguresBar } from "./figures-bar";

export type ShownOccasionCard = OccasionCardFigures & {
  typeName: string;
  colour: number;
};

export function OccasionCard({
  card,
  actions,
}: {
  card: ShownOccasionCard;
  actions?: ((occasionId: string) => React.ReactNode) | undefined;
}) {
  return (
    <li
      aria-label={card.typeName}
      className="flex w-80 flex-col gap-1.5 p-1 text-sm"
    >
      <span className="flex items-center gap-2 font-medium">
        <span
          aria-hidden
          className={cn(
            "size-2.5 shrink-0 rounded-full",
            typeColour(card.colour).solid,
          )}
        />
        <span>{card.typeName}</span>
      </span>
      {!card.rows.every(({ takesNoMore }) => takesNoMore) && (
        <span className="text-xs text-muted-foreground">
          A fresh amount each time
        </span>
      )}
      <ul className="flex flex-col gap-3">
        {card.rows.map((row) => (
          <Row key={row.occasionId} row={row} colour={card.colour}>
            {actions?.(row.occasionId)}
          </Row>
        ))}
      </ul>
    </li>
  );
}

function Row({
  row,
  colour,
  children,
}: {
  row: OccasionRow;
  colour: number;
  children?: React.ReactNode;
}) {
  const { caseName } = row;
  const { left, takesNoMore } = row;
  const over = left !== null && left < 0;
  return (
    <li aria-label={whatForText(row)} className="flex flex-col gap-1">
      <span className="flex items-baseline justify-between gap-3">
        <span>{caseName ?? shortDayText(row.date)}</span>
        <strong
          className={cn(
            "shrink-0 font-semibold tabular-nums",
            over && "text-destructive",
            (!left || (takesNoMore && !over)) &&
              "font-normal text-muted-foreground",
          )}
        >
          {occasionLeftText(row)}
        </strong>
      </span>
      <FiguresBar figures={row} of={row.entitlement} colour={colour} />
      <span className="text-xs text-muted-foreground">
        {[
          caseName !== undefined && shortDayText(row.date),
          occasionTotalsText(row),
          deadlineRowText(row),
        ]
          .filter(Boolean)
          .join(" · ")}
      </span>
      {row.warnings.map((warning) => (
        <span
          key={warning}
          className="text-xs text-amber-700 dark:text-amber-400"
        >
          {warning}
        </span>
      ))}
      {row.adjusted.map((sentence, index) => (
        <span key={index} className="text-xs text-muted-foreground">
          {sentence}
        </span>
      ))}
      {children}
    </li>
  );
}
