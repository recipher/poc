import type { Country } from "@poc/ui/lib/countries";
import { isRegionOf } from "@poc/ui/lib/regions";
import { z } from "zod";

import { regionMessage } from "../lib/region-checks";

/** A form's optional Region, by its code, trimmed: none (`null`) when blank. */
export const regionInput = z
  .string({ error: regionMessage })
  .trim()
  .optional()
  .transform((region) => region || null);

/**
 * A `superRefine` and its options, for a schema with a `country` and a
 * `region`: refuses a Region that isn't the Country's, at `region`. It runs
 * whenever the two are each fine, though another field isn't, so it's said
 * at once, as the form's `wrongRegion` says it.
 */
export const regionOfCountry = [
  (
    { country, region }: { country: Country; region: string | null },
    ctx: z.RefinementCtx,
  ) => {
    if (region && !isRegionOf(country, region)) {
      ctx.addIssue({
        code: "custom",
        path: ["region"],
        message: regionMessage,
      });
    }
  },
  {
    when: ({ issues }: { issues: readonly { path?: PropertyKey[] }[] }) =>
      issues.every(
        ({ path }) => !["country", "region"].includes(String(path?.[0])),
      ),
  },
] as const;
