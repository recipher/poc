/**
 * What the templates of India's states and union territories have in common:
 * the shape their Shops and Establishments Acts give a Type, and the
 * sentences true of many. The figures are each template's own. Pure and
 * client-safe.
 */
import type { TypeSettings, WaitingPeriodSetting } from "../policies.ts";
import { wholeEachYear } from "./region-settings.ts";

/**
 * Earned leave, coming month by month from the first day, as India's own
 * template has it, with up to `cap` days carried over. Pro-rated only where
 * the Act has it earned by the days worked, not by time in employment.
 */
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

/** Days for illness, whole at the start of each year, with up to `cap` carried over where the Act lets them build up. */
export const sickLeave = (
  allowance: number,
  {
    after = "none",
    cap = null,
  }: { after?: WaitingPeriodSetting; cap?: number | null } = {},
): TypeSettings =>
  wholeEachYear({
    unit: "days",
    allowance,
    waitingPeriod: after,
    carryOver: {
      tiers: [{ cap, expiryMonths: null }],
      deficitCarries: false,
      protectedBy: [],
    },
  });

/** For an Act with a day of leave for every so many worked. */
export const earnedByDaysWorked = (oneFor: number, allowance: number) =>
  `The Act has a Worker earn a day of Annual leave for every ${oneFor} worked. Here everyone earns a flat ${allowance} through the year, and nobody waits.`;

/** For Punjab's Act and those made from it, where weekly days off and leave earn it too. */
export const earnedByDaysEmployed =
  "The Act has a Worker earn a day of Annual leave for every 20 in employment, weekly days off and leave among them, which is 18 in a whole year. Here everyone earns a flat 18 through the year.";

/** What the same Acts give the young. */
export const underEighteen =
  "Is under 18: a day comes for every 15 in employment, 24 a year, so add 6 days of Annual leave each Leave year with an Adjustment. Up to 40 days carry over, not 30, so add what the cap cuts off too.";

/** For an Act that gives a year's leave at once, `after` so long. */
export const givenAfter = (after: string) =>
  `The Act gives a year’s Annual leave whole, after ${after}. Here it comes month by month from the first day, so nobody has it later.`;

/** Casual leave, which no template can set. */
export const casualLeave = (days: number) =>
  `The Act also gives ${days} days of casual leave a year. It isn’t one of the six Types a template sets, so it’s for each Worker, below.`;

/** How to give what `casualLeave` leaves out. */
export const giveCasualLeave = (days: number, once = "") =>
  `Is covered by the Act: it gives them ${days} days of casual leave a year${once}. Add a Type for it to this Policy, counted per Leave year, with ${days} days given upfront and none carried over.`;

/** What counting Sickness replaces. */
export const replacesSickness =
  "Sickness counts here, where India’s own template only records it. The Act gives nothing for a longer illness.";

/** What none of the Acts gives. */
export const nothingElse =
  "The Act gives no paternity, bereavement or marriage leave, and no more maternity leave than India’s own template, so those are left to it.";

/** Who has less than a template gives, where an Act's threshold leaves them out. */
export const smallerEmployers =
  "A smaller employer owes only what India’s own template gives. Time can’t tell them apart, so their Workers have this too, unless their Account has a Policy of its own.";

/** For an Act whose own annual leave is under India's. */
export const lessAnnualLeave = (days: number, inAll: number) =>
  `Its own annual leave is ${days} days, and up to ${inAll} may build up, less than India’s own template gives, so that’s left to the Country’s.`;

/** For sick leave the Act doesn't pay in full. */
export const atHalfPay =
  "The Act pays sick leave at half pay. Time counts the days and not the pay, so agree that apart.";
