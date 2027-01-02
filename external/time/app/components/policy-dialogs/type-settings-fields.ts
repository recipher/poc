import type { TypeSettingsField } from "../../lib/type-settings/index";

/**
 * The settings with no field of their own in a Type's own dialog: an Arrival's
 * unit is its `unit` there, and the others are set in dialogs of their own, where
 * each Step and Case has its line.
 */
type WithoutField = Extract<
  TypeSettingsField,
  | "arrivalUnit"
  | "steps"
  | `steps.${number}`
  | "stepsCountFrom"
  | "protectedBy"
  | "schedulingRules"
  | `cases.${number}.${string}`
>;

type DrawnField = Exclude<TypeSettingsField, WithoutField>;

const inOrder = [
  "counts",
  "unit",
  "dayCount",
  "restDay",
  "backdating",
  "backdatingDays",
  "allowance",
  "accrual",
  "canBeTaken",
  "waitingPeriod",
  "waitingPeriodLength",
  "waitingPeriodVariant",
  "wholeFirstYear",
  "firstYearMonthAmount",
  "firstYearMost",
  "wholeLastYearFrom",
  "carryOverCap",
  "carryOverExpiry",
  "secondTierCap",
  "secondTierExpiry",
  "rollingAllowance",
  "rollingLength",
  "rollingLengthUnit",
  "rollingRuns",
  "cases",
  "occasionGives",
  "occasionAllowance",
  "deadlineCount",
  "deadlineBy",
  "deadlineUnit",
  "arrivalAllowance",
  "arrivalAllowanceForSeveral",
  "windowOpensWeeks",
  "windowCloses",
  "windowClosesUnit",
  "mostBlocks",
] as const satisfies readonly DrawnField[];

type LeftOut = Exclude<DrawnField, (typeof inOrder)[number]>;

/**
 * The fields of a Type's settings that can be wrong, in the order they're drawn.
 * One left out fails the typecheck, which names it, as its error would show above
 * the form and not beside it.
 */
export const typeSettingsFields: [LeftOut] extends [never]
  ? readonly DrawnField[]
  : { leftOut: LeftOut } = inOrder;
