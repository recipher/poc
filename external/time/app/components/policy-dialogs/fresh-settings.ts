import type { ArrivalSetting, OccasionSetting } from "../../lib/policies";
import type { RollingSetting } from "../../lib/rolling-setting";

export const freshRolling: RollingSetting = {
  allowance: 0,
  length: { count: 12, unit: "months" },
  runs: "backward",
  proRate: true,
};

export const freshOccasion: OccasionSetting = {
  unit: "days",
  proRate: false,
  gives: { allowance: null, deadline: null, mostBlocks: null },
};

export const freshArrival: ArrivalSetting = {
  unit: "weeks",
  allowance: 12,
  allowanceForSeveral: null,
  window: { opensWeeksBefore: 0, closes: { count: 1, unit: "years" } },
  mostBlocks: null,
};
