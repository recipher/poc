/**
 * Whether a Type counted per Leave year is pro-rated by a Worker's Working
 * patterns, or leaves it to the layer above, where a form doesn't show it.
 */
import type { PerLeaveYear } from "../policies.ts";
import { countsEveryDay } from "../unit-facts.ts";
import { inheritedFlag, type InheritedFlagRow } from "./inherited-flag.ts";
import { ticked } from "./sent.ts";
import type { Setting } from "./setting.ts";

export type ProRatingSlice = Pick<PerLeaveYear, "proRate">;

export type ProRatingRow = InheritedFlagRow<"proRate">;

const { shown, write, rows, change } = inheritedFlag("proRate");

export const proRatingSetting: Setting<ProRatingSlice, ProRatingRow> = {
  form: {
    write,
    /** Never said in calendar days, which no pattern pro-rates (ADR 0119). */
    read: (sent, { unit }) =>
      shown(sent) && !countsEveryDay(unit)
        ? { proRate: ticked(sent, "proRate") }
        : {},
  },
  rows,
  change: {
    ...change,
    /** Only where it isn't, as pro-rating goes unsaid. */
    read: ({ proRate }) => (proRate === false ? { proRate } : {}),
  },
};
