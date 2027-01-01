import type * as React from "react";

import { Badge } from "../components/badge";
import type { Tone } from "./tone";

/** How each value of a state is shown, by the value its owner's App holds. */
export type States = Partial<Record<string, { label: string; tone: Tone }>>;

/** What a badge for one state takes beside it. */
export type StateBadgeProps = Omit<
  React.ComponentProps<typeof Badge>,
  "variant" | "tone" | "children"
>;

/**
 * The badge behind each pattern for one state. A value it doesn't know, from a
 * newer deploy of its owner, is `neutral` and shown as it came.
 */
export function StateBadge({
  states,
  state,
  ...props
}: StateBadgeProps & { states: States; state: string }) {
  const { label, tone } = states[state] ?? {
    label: state,
    tone: "neutral" as const,
  };
  return (
    <Badge tone={tone} {...props}>
      {label}
    </Badge>
  );
}
