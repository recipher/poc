/**
 * How the amounts a Policy's forms send are read and checked, by the unit
 * they're typed in, with what each says when it isn't one.
 */
import { z } from "zod";

export {
  inHalves,
  minutesTyped,
  inMinutes,
  wholeIn,
  isAmount,
  amountMessage,
} from "../lib/type-settings/amounts.ts";

/** A ticked checkbox, as a form sends it: present or not. */
export const ticked = z
  .string()
  .optional()
  .transform((value) => value !== undefined);

/** A number typed into a form, or nothing. */
export const typedNumber = z
  .string()
  .optional()
  .transform((value) =>
    value === undefined || value.trim() === "" ? undefined : Number(value),
  );
