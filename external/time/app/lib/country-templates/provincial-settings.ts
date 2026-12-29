/**
 * What the templates of Canada's provinces and territories have in common:
 * the shape their law gives each Type, and the sentences true of all of
 * them. The figures are each template's own. Pure and client-safe.
 */
import {
  noCarryOver,
  type TypeSettings,
  type WindowSetting,
} from "../policies.ts";

const taken = { approval: true, backdating: "unlimited" } as const;

/**
 * Vacation given whole on each anniversary, more from each of `steps`, in
 * the Worker's own weeks. It never lapses: the law has the employer give it.
 * Nothing in the first year, unless `fromTheStart`.
 */
export const vacation = (
  allowance: number,
  steps: { months: number; allowance: number }[],
  { fromTheStart = false } = {},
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

/** So many Working days a Leave year, whole for everyone, once `after` is over. */
export const daysAYear = (
  allowance: number,
  after: { length: number; unit: "weeks" | "days" } | "none",
  {
    approval = false,
    steps = [],
  }: {
    approval?: boolean;
    steps?: { months: number; allowance: number }[];
  } = {},
): TypeSettings => ({
  approval,
  backdating: "unlimited",
  counting: {
    per: "leaveYear",
    unit: "days",
    allowance,
    ...(steps.length > 0 && { steps: { countFrom: "reachedIn", list: steps } }),
    proRate: false,
    wholeFirstYear: true,
    accrual: "upfront",
    waitingPeriod:
      after === "none" ? after : { ...after, variant: "creditedAtEnd" },
    carryOver: noCarryOver,
  },
});

/** So many weeks for each birth or placement, in its Window. */
export const weeksForAChild = (
  allowance: number,
  opensWeeksBefore: number,
  closes: WindowSetting["closes"],
): TypeSettings => ({
  ...taken,
  counting: {
    per: "arrival",
    unit: "weeks",
    allowance,
    allowanceForSeveral: null,
    window: { opensWeeksBefore, closes },
    mostBlocks: null,
  },
});

/** Working days for each Occasion, by Case, with no Deadline but where one says. */
export const daysByCase = (
  cases: {
    name: string;
    allowance: number;
    deadline?: { by: "start" | "finish"; count: number; unit: "months" };
    mostBlocks?: number;
  }[],
): TypeSettings => ({
  ...taken,
  counting: {
    per: "occasion",
    unit: "days",
    proRate: false,
    gives: {
      cases: cases.map(({ deadline = null, mostBlocks = null, ...one }) => ({
        ...one,
        deadline,
        mostBlocks,
      })),
    },
  },
});

/** What every one of these leaves out, or rests on Canada's own Policy for. */
export const everywhere = [
  "This replaces all that Canada’s own template says of these Types, which is only for federally regulated employers.",
  "The Leave year and Holidays come from the Country Policy for Canada. These figures need a Leave year on the Start date, as Canada’s template has it.",
] as const;

/** Whom the federal code covers, and how to give them its leave instead of `region`'s. */
export const federallyRegulated = (region: string) =>
  `Works for a federally regulated employer, such as a bank, an airline, a telecom, a broadcaster or transport between provinces: the Canada Labour Code applies, not the law of ${region}. Put them in an Account whose Policy for Canada sets every Type here as Canada’s template does, as it comes before this one. Give that Account no Policy for ${region}.`;

/** Why most provinces' templates need a workaround: the leave `seriouslyIll` gives by hand. */
export const alsoLongIllness =
  "The law also gives up to 27 weeks for a serious illness or injury. Here Sickness has only the days it gives each year, and the rest is for each Worker, below.";

/** What a leaver loses of the vacation they've earned, where it's given on each anniversary. */
export const vacationCut =
  "A year’s Annual leave is earned in the year before it. Time still cuts it to a share for someone who leaves part-way through the year they take it in.";

/** How to give a leaver back what `vacationCut` says they lose. */
export const leavesWithVacation =
  "Leaves part-way through a Leave year, after their first 12 months: give them the whole of that year’s Annual leave, not a share, with an Adjustment.";

const them = (types: string) => (types.includes(" and ") ? "them" : "it");

/** What a leaver loses of `types`, days the law gives whole each year. */
export const yearsDaysCut = (types: string) =>
  `The law gives the year’s ${types} whole. Time cuts ${them(types)} to a share for someone who leaves part-way through a Leave year.`;

/** How to give a leaver back what `yearsDaysCut` says they lose. */
export const leavesWithDays = (types: string) =>
  `Leaves part-way through a Leave year: give them the whole of that year’s ${types}, not a share, with an Adjustment.`;

/** For days a law gives by the calendar year. */
export const newCalendarYear = (types: string) =>
  `Has used their ${types} when a new calendar year starts: the law counts these days by the calendar year, so add the new year’s with an Adjustment if their Leave year has yet to end.`;

/** For the long leave for illness that most provinces give beside their few days. */
export const seriouslyIll = (when: string) =>
  `Is seriously ill or injured: add up to 27 of their weeks to their Sickness with an Adjustment, 135 days for someone on five days a week. The law gives them ${when}, unpaid.`;

/** For leave far longer than Bereavement leave may hold. */
export const childsDeath = (whose: string) =>
  `Loses ${whose}: record up to 104 weeks under a Type of its own, counted per Occasion in weeks.`;
