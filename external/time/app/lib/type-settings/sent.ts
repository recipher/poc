import { mostBlocksLimit, policyMessages as messages } from "../policies.ts";
import { heldInMinutes, type Unit } from "../unit-facts.ts";
import { minutesTyped, wholeIn } from "./amounts.ts";
import type { Fields, Issue } from "./setting.ts";

export const ticked = (sent: Fields, field: string) =>
  sent[field] !== undefined;

export const typedNumber = (sent: Fields, field: string) => {
  const value = sent[field];
  return value === undefined || value.trim() === "" ? undefined : Number(value);
};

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

export function blocksSent(sent: Fields, issue: Issue) {
  if (!ticked(sent, "blocksLimited")) return null;
  const mostBlocks = typedNumber(sent, "mostBlocks");
  if (!wholeIn(mostBlocks, 1, mostBlocksLimit)) {
    issue("mostBlocks", messages.mostBlocks);
  }
  return mostBlocks!;
}
