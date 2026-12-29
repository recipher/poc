import { cn } from "@poc/ui/lib/utils";

import { resolveType, type Resolved } from "../lib/effective-policy";
import { type LeaveYearUnit, perYearOf, type Type } from "../lib/policies";
import { type StepDifference, stepDifferences } from "../lib/step-differences";
import type { Step } from "../lib/steps";
import { countsFromText, stepText } from "../lib/steps-text";
import { AboveGives, AddedTag } from "./case-marks";
import type { GridLayer } from "./policy-grid";

/** A resolved Type's Steps, with their unit: none if it can't have any. */
const steppingIn = (resolved: Resolved | undefined) => {
  const counting = resolved && perYearOf(resolved.settings);
  return counting
    ? { steps: counting.steps, unit: counting.unit ?? ("days" as const) }
    : undefined;
};

/** A line of a layer's cell: one of its Steps, or one it leaves out. */
type Line = StepDifference & { leftOut?: true };

/** A line in a cell's label: "2 years · 12 days (Japan: 11 days)", "3 years · 14 days, added". */
const lineText = (
  { step, added, was, leftOut }: Line,
  unit: LeaveYearUnit,
  aboveName: string,
) =>
  `${stepText(step, unit)}${leftOut ? ", left out" : added ? ", added" : ""}${
    was ? ` (${aboveName}: ${was})` : ""
  }`;

/**
 * The lines of a layer's Steps against `above`'s, if that has the Type per
 * Leave year, in order of service, with those it leaves out among them.
 */
const linesOf = (
  own: NonNullable<ReturnType<typeof steppingIn>>,
  above: ReturnType<typeof steppingIn>,
): Line[] => {
  const list = own.steps?.list ?? [];
  if (!above) return list.map((step) => ({ step, added: false }));
  const { steps, leftOut } = stepDifferences(
    { unit: own.unit, list },
    { unit: above.unit, list: above.steps?.list ?? [] },
  );
  return [
    ...steps,
    ...leftOut.map((step: Step) => ({
      step,
      added: false,
      leftOut: true as const,
    })),
  ].sort((a, b) => a.step.months - b.step.months);
};

/**
 * The Steps row under a Type that counts per Leave year in the Policy's own
 * stack (ADR 0105), indented: a line for each Step in each layer's cell and
 * which Leave year they count for, or "None", bold where the layer sets the
 * Type and faint where it comes from the left, a dash where the Type doesn't count per Leave year; only the
 * Policy's own cell opening the dialog that sets them, while the Type isn't
 * Archived. A layer that sets the Type says how each Step differs from the
 * layer above's: what that gives, one added, or one left out, struck
 * through.
 */
export function StepsRow({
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
        Steps
      </th>
      {stack.map((layer, index) => {
        const stepping = steppingIn(
          resolveType(stack.slice(0, index + 1), type.id),
        );
        const setHere = layer.entries[type.id] !== undefined;
        const above = setHere
          ? resolveType(stack.slice(0, index), type.id)
          : undefined;
        const aboveName = above?.from.name ?? "";
        const aboveUnit = steppingIn(above)?.unit ?? "days";
        const lines = stepping ? linesOf(stepping, steppingIn(above)) : [];
        const countsFrom =
          stepping?.steps && countsFromText[stepping.steps.countFrom];
        const content = stepping ? (
          <span
            className={cn(
              "block text-xs",
              setHere
                ? "font-medium text-foreground"
                : "text-muted-foreground/70",
            )}
          >
            {!countsFrom && <span className="block">None</span>}
            {lines.map(({ step, added, was, leftOut }) => (
              <span key={step.months} className="block">
                {leftOut ? (
                  <s className="font-normal">{stepText(step, aboveUnit)}</s>
                ) : (
                  <span>{stepText(step, stepping.unit)}</span>
                )}
                {added && <AddedTag />}
                <AboveGives name={aboveName} was={was ? [was] : []} />
              </span>
            ))}
            {countsFrom && (
              <span
                className={cn(
                  "block font-normal",
                  setHere && "text-muted-foreground",
                )}
              >
                {countsFrom}
              </span>
            )}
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
            {own && !type.archived && stepping ? (
              <button
                type="button"
                className={cn(cell, "hover:bg-muted")}
                aria-label={`${type.name}’s Steps: ${[
                  ...(countsFrom ? [] : ["None"]),
                  ...lines.map((line) =>
                    lineText(
                      line,
                      line.leftOut ? aboveUnit : stepping.unit,
                      aboveName,
                    ),
                  ),
                ].join("; ")}${countsFrom ? `. ${countsFrom}` : ""}`}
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
