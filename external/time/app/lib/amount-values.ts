import { heldInMinutes, type Unit } from "./unit-facts.ts";

export const amountValues = (
  field: string,
  amount: number,
  unit: Unit,
): Record<string, string> =>
  heldInMinutes(unit)
    ? {
        [field]: String(Math.floor(amount / 60)),
        [`${field}Minutes`]: String(amount % 60),
      }
    : { [field]: String(amount) };
