import type { FieldErrors } from "../hooks/use-inline-checks";
import { isDate } from "./date";

/** The fields a User fills in to add a Closure in `patterns/closures-and-holidays`. */
export const closureFields = ["date", "name"] as const;
export type ClosureField = (typeof closureFields)[number];

/**
 * What's wrong with a Closure, said in the browser before it's sent. The server
 * stays the authority: have it use this too.
 */
export function checkClosure(
  values: Record<string, string>,
): FieldErrors<ClosureField> {
  return isDate(values.date ?? "") ? {} : { date: "Choose a date" };
}
