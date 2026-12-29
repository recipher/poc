/** How a form's fields are read, each as a browser sends it. Client-safe. */
import { mostBlocksLimit, policyMessages as messages } from "../policies.ts";
import { heldInMinutes, type Unit } from "../unit-facts.ts";
import { minutesTyped, wholeIn } from "./amounts.ts";
import type { Fields, Issue } from "./setting.ts";

/** Whether `field` was sent, as a ticked checkbox is. */
export const ticked = (sent: Fields, field: string) =>
  sent[field] !== undefined;

/** The number typed in `field`, `NaN` if it isn't one, or nothing where blank. */
export const typedNumber = (sent: Fields, field: string) => {
  const value = sent[field];
  return value === undefined || value.trim() === "" ? undefined : Number(value);
};

/** The amount typed in `field`, in hours with the minutes in `<field>Minutes`. */
export const typedAmount = (
  sent: Fields,
  field: string,
  unit: Unit | undefined,
) =>
  heldInMinutes(unit)
    ? minutesTyped(
        typedNumber(sent, field),
        typedNumber(sent, `${field}Minutes`),
      )
    : typedNumber(sent, field);

/**
 * Which of `choices` was sent in `field`, or nothing where none was; what
 * isn't one is said to `issue` as `message`.
 */
export function chosen<Choice extends string>(
  sent: Fields,
  field: string,
  choices: readonly Choice[],
  message: string,
  issue: Issue,
): Choice | undefined {
  const value = sent[field];
  if (value === undefined) return undefined;
  const choice = choices.find((known) => known === value);
  if (choice === undefined) issue(field, message);
  return choice;
}

/**
 * The most Blocks sent, `null` for any number, those that aren't a whole
 * number of them said to `issue`.
 */
export function blocksSent(sent: Fields, issue: Issue) {
  if (!ticked(sent, "blocksLimited")) return null;
  const mostBlocks = typedNumber(sent, "mostBlocks");
  if (!wholeIn(mostBlocks, 1, mostBlocksLimit)) {
    issue("mostBlocks", messages.mostBlocks);
  }
  return mostBlocks!;
}
