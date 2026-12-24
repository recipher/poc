import { cn } from "@poc/ui/lib/utils";

import { resolveType, type Resolved } from "../lib/effective-policy";
import type { Type } from "../lib/policies";
import { stepsText, stepText } from "../lib/steps-text";
import type { GridLayer } from "./policy-grid";

/** A resolved Type's Steps, with their unit: none if it isn't per Leave year. */
const steppingIn = (resolved: Resolved | undefined) => {
  const counting = resolved?.settings.counting;
  return counting?.per === "leaveYear"
    ? { steps: counting.steps, unit: counting.unit ?? ("days" as const) }
    : undefined;
};

/**
 * The Steps row under a Type that counts per Leave year in the Policy's own
 * stack (ADR 0105), indented: a line for each Step in each layer's cell, or
 * "None", bold where the layer sets the Type and faint where it comes from
 * the left, a dash where the Type doesn't count per Leave year; only the
 * Policy's own cell opening the dialog that sets them, while the Type isn't
 * Archived.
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
        const content = stepping ? (
          <span
            className={cn(
              "block text-xs",
              layer.entries[type.id] !== undefined
                ? "font-medium text-foreground"
                : "text-muted-foreground/70",
            )}
          >
            {stepping.steps?.list.map((step) => (
              <span key={step.months} className="block">
                {stepText(step, stepping.unit)}
              </span>
            )) ?? "None"}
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
                aria-label={`${type.name}’s Steps: ${stepsText(stepping.steps, stepping.unit)}`}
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
