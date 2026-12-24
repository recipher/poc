import type { ArrivalSetting, OccasionSetting } from "../../lib/policies";
import type { RollingSetting } from "../../lib/rolling-setting";

/**
 * Where a per-Rolling-period setting starts when a Type first counts so:
 * in any 12 months, its Allowance still to be given, pro-rated.
 */
export const freshRolling: RollingSetting = {
  allowance: 0,
  length: { count: 12, unit: "months" },
  runs: "backward",
  proRate: true,
};

/**
 * Where a per-Occasion setting starts when a Type first counts per
 * Occasion: in Working days, its Allowance still to be given, not
 * pro-rated, with no Deadline and any number of Blocks.
 */
export const freshOccasion: OccasionSetting = {
  unit: "days",
  proRate: false,
  gives: { allowance: null, deadline: null, mostBlocks: null },
};

/**
 * Where a per-Arrival setting starts when a Type first counts per Arrival:
 * 12 weeks, from the day to a year after, any number of Blocks.
 */
export const freshArrival: ArrivalSetting = {
  unit: "weeks",
  allowance: 12,
  allowanceForSeveral: null,
  window: { opensWeeksBefore: 0, closes: { count: 1, unit: "years" } },
  mostBlocks: null,
};
