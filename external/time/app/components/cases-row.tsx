import { cn } from "@poc/ui/lib/utils";
import type { ReactNode } from "react";

import {
  type CaseDifference,
  caseDifferences,
  differs,
} from "../lib/case-differences";
import { caseAmountText, casesIn, casesShown, casesText } from "../lib/cases";
import { resolveType } from "../lib/effective-policy";
import type { OccasionUnit, Type } from "../lib/policies";
import { AboveGives, AddedTag } from "./case-marks";
import type { GridLayer } from "./policy-grid";

/**
 * The Cases row under a Type counted per Occasion by Case in the Policy's
 * own stack, indented: in each layer's cell its first 10 Cases, a line
 * each, then how many more, bold where the layer sets the Type and faint
 * where it comes from the left, a dash where it lists none; only the
 * Policy's own cell opening the dialog that sets them, while the Type isn't
 * Archived. A layer that sets the list says how it differs from the layer
 * above's, if that has one: what that gives, a Case added, or one left out,
 * struck through. Those are shown however long the list.
 */
export function CasesRow({
  type,
  stack,
  onOpen,
}: {
  type: Type;
  stack: GridLayer[];
  onOpen: () => void;
}) {
  const policy = stack.at(-1)!;
  const cell = "block w-full rounded px-2 py-1.5 text-left";
  return (
    <tr>
      <th
        scope="row"
        className="sticky left-0 z-10 border-b bg-background py-2 pr-3 pl-4 text-left align-top font-normal"
      >
        Cases
      </th>
      {stack.map((layer, index) => {
        const listed = casesIn(
          resolveType(stack.slice(0, index + 1), type.id)?.settings,
        );
        const setHere = layer.entries[type.id] !== undefined;
        const above = setHere
          ? resolveType(stack.slice(0, index), type.id)
          : undefined;
        const aboveName = above?.from.name ?? "";
        const { cases, leftOut } = listed
          ? // Against itself, so no different, where there's no list above.
            caseDifferences(listed, casesIn(above?.settings) ?? listed)
          : { cases: [], leftOut: [] };
        const shown = cases.filter(
          (one, at) => at < casesShown || differs(one),
        );
        const more = cases.length - shown.length;
        const content: ReactNode = listed ? (
          <span
            className={cn(
              "block text-xs",
              !setHere && "text-muted-foreground/70",
            )}
          >
            {shown.map((difference) => (
              <CaseInCell
                key={difference.one.name}
                difference={difference}
                aboveName={aboveName}
                unit={listed.unit}
                setHere={setHere}
              />
            ))}
            {more > 0 && <span className="block">and {more} more</span>}
            {leftOut.map(({ name }) => (
              <span key={name} className="block break-words">
                <s>{name}</s>
                <span className="sr-only">, left out</span>
              </span>
            ))}
          </span>
        ) : (
          <span aria-hidden>–</span>
        );
        const own = layer.id === policy.id;
        return (
          <td
            key={layer.id}
            className={cn(
              "border-b border-l p-0.5 align-top",
              own && "bg-primary/5",
            )}
          >
            {own && !type.archived && listed ? (
              <button
                type="button"
                className={cn(cell, "hover:bg-muted")}
                aria-label={`${type.name}’s Cases: ${[
                  ...shown.map((one) =>
                    differenceText(one, listed.unit, aboveName),
                  ),
                  ...(more > 0 ? [`and ${more} more`] : []),
                  ...leftOut.map(({ name }) => `${name}, left out`),
                ].join("; ")}`}
                onClick={onOpen}
              >
                {content}
              </button>
            ) : (
              <span className={cell}>{content}</span>
            )}
          </td>
        );
      })}
    </tr>
  );
}

/** A Case in a cell's label: "Marriage, 5 days (Spain: 3 days)", "Exam, 1 day, added". */
const differenceText = (
  { one, added, was }: CaseDifference,
  unit: OccasionUnit,
  aboveName: string,
) =>
  `${casesText([one], unit)}${added ? ", added" : ""}${
    was.length > 0 ? ` (${aboveName}: ${was.join(", ")})` : ""
  }`;

/** One Case in a cell: its name, what it gives, and how the layer above's differs. */
function CaseInCell({
  difference: { one, added, was },
  aboveName,
  unit,
  setHere,
}: {
  difference: CaseDifference;
  /** The Policy the layer above's comes from. */
  aboveName: string;
  unit: OccasionUnit;
  setHere: boolean;
}) {
  return (
    <span className="block break-words">
      <span className={cn(setHere && "font-medium text-foreground")}>
        {one.name}
      </span>
      {": "}
      <span className={cn(setHere && "text-muted-foreground")}>
        {caseAmountText(one, unit)}
      </span>
      {added && <AddedTag />}
      <AboveGives name={aboveName} was={was} />
    </span>
  );
}
