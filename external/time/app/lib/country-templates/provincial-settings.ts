import type { TypeSettings, WholeLastYearFrom } from "../policies.ts";
import { wholeEachYear } from "./region-settings.ts";

export const vacation = (
  allowance: number,
  steps: { months: number; allowance: number }[],
  {
    fromTheStart = false,
    wholeLastYearFrom,
  }: { fromTheStart?: boolean; wholeLastYearFrom?: WholeLastYearFrom } = {},
): TypeSettings => ({
  approval: true,
  backdating: "none",
  counting: {
    per: "leaveYear",
    unit: "days",
    allowance,
    ...(steps.length > 0 && { steps: { countFrom: "reachedIn", list: steps } }),
    proRate: true,
    scalesUp: true,
    wholeFirstYear: false,
    ...(wholeLastYearFrom && { wholeLastYearFrom }),
    accrual: "upfront",
    waitingPeriod: fromTheStart
      ? "none"
      : { length: 12, unit: "months", variant: "nothingUntilEnd" },
    carryOver: {
      tiers: [{ cap: "unlimited", expiryMonths: null }],
      deficitCarries: false,
      protectedBy: [],
    },
  },
});

export const daysAYear = (
  allowance: number,
  after: { length: number; unit: "weeks" | "days" } | "none",
  {
    approval = false,
    steps = [],
    wholeLastYearFrom,
  }: {
    approval?: boolean;
    steps?: { months: number; allowance: number }[];
    wholeLastYearFrom?: WholeLastYearFrom;
  } = {},
): TypeSettings =>
  wholeEachYear({
    unit: "days",
    allowance,
    steps,
    approval,
    ...(wholeLastYearFrom && { wholeLastYearFrom }),
    waitingPeriod:
      after === "none" ? after : { ...after, variant: "creditedAtEnd" },
  });

export const everywhere = [
  "This replaces all that Canada’s own template says of these Types, which is only for federally regulated employers.",
  "The Leave year and Holidays come from the Country Policy for Canada. These figures need a Leave year on the Start date, as Canada’s template has it.",
] as const;

export const federallyRegulated = (region: string) =>
  `Works for a federally regulated employer, such as a bank, an airline, a telecom, a broadcaster or transport between provinces: the Canada Labour Code applies, not the law of ${region}. Put them in an Account whose Policy for Canada sets every Type here as Canada’s template does, as it comes before this one. Give that Account no Policy for ${region}.`;

export const alsoLongIllness =
  "The law also gives up to 27 weeks for a serious illness or injury. Here Sickness has only the days it gives each year, and the rest is for each Worker, below.";

export const newCalendarYear = (types: string) =>
  `Has used their ${types} when a new calendar year starts: the law counts these days by the calendar year, so add the new year’s with an Adjustment if their Leave year has yet to end.`;

export const needsLongIllnessLeave = (when: string) =>
  `Is seriously ill or injured: add up to 27 of their weeks to their Sickness with an Adjustment, 135 days for someone on five days a week. The law gives them ${when}, unpaid.`;

export const childsDeath = (whose: string) =>
  `Loses ${whose}: record up to 104 weeks under a Type of its own, counted per Occasion in weeks.`;
