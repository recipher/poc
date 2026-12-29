/**
 * What the templates of Canada's provinces and territories have in common:
 * the shape their law gives each Type, and the sentences true of all of
 * them. The figures are each template's own. Pure and client-safe.
 */
import type {
  CarryOverRule,
  TypeSettings,
  WindowSetting,
} from "../policies.ts";

const taken = { approval: true, backdating: "unlimited" } as const;
const noCarryOver: CarryOverRule = {
  tiers: [{ cap: null, expiryMonths: null }],
  deficitCarries: false,
  protectedBy: [],
};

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

/** For a leaver, whose last Leave year Time cuts short. */
export const leaver =
  "Has a Leaving date: Time cuts their last Leave year’s Sickness to the part they’re employed for. Put the rest back with an Adjustment.";

/** For days a law gives by the calendar year. */
export const newCalendarYear = (types: string) =>
  `Has used their ${types} when a new calendar year starts: the law counts these days by the calendar year, so add the new year’s with an Adjustment if their Leave year has yet to end.`;

/** For the long leave for illness that most provinces give beside their few days. */
export const seriouslyIll = (when: string) =>
  `Is seriously ill or injured: add up to 27 of their weeks to their Sickness with an Adjustment, 135 days for someone on five days a week. The law gives them ${when}, unpaid.`;

/** For leave far longer than Bereavement leave may hold. */
export const childsDeath = (whose: string) =>
  `Loses ${whose}: record up to 104 weeks under a Type of its own, counted per Occasion in weeks.`;
