import type { PerLeaveYear } from "../policies.ts";
import { countsEveryDay } from "../unit-facts.ts";
import { inheritedFlag, type InheritedFlagRow } from "./inherited-flag.ts";
import { ticked } from "./sent.ts";
import type { Setting } from "./setting.ts";

export type ScalingUpSlice = Pick<PerLeaveYear, "scalesUp">;

export type ScalingUpRow = InheritedFlagRow<"scalesUp">;

const { shown, write, rows, change } = inheritedFlag("scalesUp");

export const scalingUpSetting: Setting<ScalingUpSlice, ScalingUpRow> = {
  form: {
    write,
    read(sent, { unit }) {
      const notProRated =
        ticked(sent, "proRateShown") && !ticked(sent, "proRate");
      return shown(sent) && !notProRated && !countsEveryDay(unit)
        ? { scalesUp: ticked(sent, "scalesUp") }
        : {};
    },
  },
  rows,
  change,
};
