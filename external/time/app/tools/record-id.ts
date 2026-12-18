import { z } from "zod";

/**
 * A record's id as a Tool takes one: never a name, which has spaces and
 * which FGA would refuse to be asked about, so a name is refused as
 * `invalid_input`, for the model to correct, before anything is asked.
 * The platform's `@poc/tools` exports the same `recordId` from a later
 * commit than the one vendored here: drop this for it at the next
 * re-vendor that brings it.
 */
export const recordId = z
  .string()
  .trim()
  .regex(/^[\w-]{1,64}$/, "Not an id: ids have no spaces.");
