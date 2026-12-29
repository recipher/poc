import { heldInMinutes, type Unit } from "./unit-facts.ts";

/**
 * The fields an amount in `unit` is typed into, named `field`: in hours,
 * whole hours in `field` and the minutes left in `<field>Minutes`; else
 * the number in `field`.
 */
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
