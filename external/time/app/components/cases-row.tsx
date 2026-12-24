import { cn } from "@poc/ui/lib/utils";
import type { ReactNode } from "react";

import {
  caseAmountText,
  casesIn,
  casesShown,
  casesText,
  type OccasionCase,
} from "../lib/cases";
import { resolveType } from "../lib/effective-policy";
import type { OccasionUnit, Type } from "../lib/policies";
import type { GridLayer } from "./policy-grid";

/**
 * The Cases row under a Type counted per Occasion by Case in the Policy's
 * own stack, indented: in each layer's cell its first 10 Cases, a line
 * each, then how many more, bold where the layer sets the Type and faint
 * where it comes from the left, a dash where it lists none; only the
 * Policy's own cell opening the dialog that sets them, while the Type isn't
 * Archived.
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
        const more = (listed?.cases.length ?? 0) - casesShown;
        const content: ReactNode = listed ? (
          <span
            className={cn(
              "block text-xs",
              !setHere && "text-muted-foreground/70",
            )}
          >
            {listed.cases.slice(0, casesShown).map((one) => (
              <CaseInCell
                key={one.name}
                one={one}
                unit={listed.unit}
                setHere={setHere}
              />
            ))}
            {more > 0 && <span className="block">and {more} more</span>}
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
                aria-label={`${type.name}’s Cases: ${casesText(listed.cases.slice(0, casesShown), listed.unit)}${more > 0 ? `; and ${more} more` : ""}`}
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

/** One Case in a cell: its name, and what it gives. */
function CaseInCell({
  one,
  unit,
  setHere,
}: {
  one: OccasionCase;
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
    </span>
  );
}
