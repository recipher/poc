/**
 * Whether a Type counted per Leave year scales its Allowance up for more than
 * full-time, or leaves it to the layer above, where a form doesn't show it.
 * Said only beside pro-rating, never in calendar days, which has none.
 */
import type { PerLeaveYear } from "../policies.ts";
import { countsEveryDay } from "../unit-facts.ts";
import { ticked } from "./sent.ts";
import type { Setting } from "./setting.ts";

export type ScalingUpSlice = Pick<PerLeaveYear, "scalesUp">;

export interface ScalingUpRow {
  scalesUp: boolean | null;
}

const said = (scalesUp: unknown) =>
  typeof scalesUp === "boolean" ? { scalesUp } : {};

export const scalingUpSetting: Setting<ScalingUpSlice, ScalingUpRow> = {
  form: {
    write: ({ scalesUp }) => ({
      ...(scalesUp != null && { scalesUpShown: "on" }),
      ...(scalesUp && { scalesUp: "on" }),
    }),
    read(sent, { unit }) {
      const notProRated =
        ticked(sent, "proRateShown") && !ticked(sent, "proRate");
      return ticked(sent, "scalesUpShown") &&
        !notProRated &&
        !countsEveryDay(unit)
        ? { scalesUp: ticked(sent, "scalesUp") }
        : {};
    },
  },
  rows: {
    none: { scalesUp: null },
    write: ({ scalesUp = null }) => ({ scalesUp }),
    read: ({ scalesUp }) => said(scalesUp),
  },
  change: {
    write: ({ scalesUp }) => said(scalesUp),
    read: ({ scalesUp }) => said(scalesUp),
  },
};
