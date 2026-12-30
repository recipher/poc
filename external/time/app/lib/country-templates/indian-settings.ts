import type {
  TypeSettings,
  WaitingPeriodSetting,
  WholeLastYearFrom,
} from "../policies.ts";
import { wholeEachYear } from "./region-settings.ts";

export const earnedLeave = (
  allowance: number,
  cap: number,
  {
    byDaysWorked,
    unit = "days",
  }: { byDaysWorked: boolean; unit?: "days" | "calendarDays" },
): TypeSettings => ({
  approval: true,
  backdating: "none",
  counting: {
    per: "leaveYear",
    unit,
    allowance,
    ...(unit === "days" && { proRate: byDaysWorked }),
    accrual: "monthly",
    waitingPeriod: "none",
    carryOver: {
      tiers: [{ cap, expiryMonths: null }],
      deficitCarries: false,
      protectedBy: [],
    },
  },
});

export const sickLeave = (
  allowance: number,
  {
    after = "none",
    cap = null,
    ...given
  }: {
    after?: WaitingPeriodSetting;
    cap?: number | null;
    wholeLastYearFrom?: WholeLastYearFrom;
  } = {},
): TypeSettings =>
  wholeEachYear({
    unit: "days",
    allowance,
    ...given,
    waitingPeriod: after,
    carryOver: {
      tiers: [{ cap, expiryMonths: null }],
      deficitCarries: false,
      protectedBy: [],
    },
  });

export const earnedByDaysWorked = (oneFor: number, allowance: number) =>
  `The Act has a Worker earn a day of Annual leave for every ${oneFor} worked. Here everyone earns a flat ${allowance} through the year, and nobody waits.`;

export const earnedByDaysEmployed =
  "The Act has a Worker earn a day of Annual leave for every 20 in employment, weekly days off and leave among them, which is 18 in a whole year. Here everyone earns a flat 18 through the year.";

export const underEighteen =
  "Is under 18: a day comes for every 15 in employment, 24 a year, so add 6 days of Annual leave with a Yearly addition. Its last Leave year is the one in which they turn 18. Up to 40 days carry over, not 30, so add what the cap cuts off with an Adjustment.";

export const givenAfter = (after: string) =>
  `The Act gives a year’s Annual leave whole, after ${after}. Here it comes month by month from the first day, so nobody has it later.`;

export const casualLeave = (days: number) =>
  `The Act also gives ${days} days of casual leave a year. It isn’t one of the six Types a template sets, so it’s for each Worker, below.`;

export const giveCasualLeave = (days: number, once = "") =>
  `Is covered by the Act: it gives them ${days} days of casual leave a year${once}. Add a Type for it to this Policy, counted per Leave year, with ${days} days given upfront and none carried over.`;

export const replacesSickness =
  "Sickness counts here, where India’s own template only records it. The Act gives nothing for a longer illness.";

export const nothingElse =
  "The Act gives no paternity, bereavement or marriage leave, and no more maternity leave than India’s own template, so those are left to it.";

export const smallerEmployers =
  "A smaller employer owes only what India’s own template gives. Time can’t tell them apart, so their Workers have this too, unless their Account has a Policy of its own.";

export const lessAnnualLeave = (days: number, inAll: number) =>
  `Its own annual leave is ${days} days, and up to ${inAll} may build up, less than India’s own template gives, so that’s left to the Country’s.`;

export const atHalfPay =
  "The Act pays sick leave at half pay. Time counts the days and not the pay, so agree that apart.";
