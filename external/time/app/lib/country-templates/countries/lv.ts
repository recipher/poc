import type { CountryTemplate } from "../template.ts";

/** The day each source here was opened. */
const checked = "2026-12-28";

/** Latvia’s statutory minimum. */
export const latvia: CountryTemplate = {
  country: "LV",
  version: 1,
  lawAsOf: "2027-01-01",
  grade: "workaround",
  setup: {
    leaveYear: { from: "startDate", months: 0 },
    holidays: { kind: "fixed" },
    timesheet: null,
    entries: {
      annual: {
        approval: true,
        backdating: "none",
        counting: {
          per: "leaveYear",
          unit: "calendarDays",
          dayCount: { days: "exceptHolidays" },
          allowance: 28,
          wholeFirstYear: false,
          accrual: "upfront",
          waitingPeriod: {
            length: 6,
            unit: "months",
            variant: "creditedAtEnd",
          },
          carryOver: {
            tiers: [{ cap: "unlimited", expiryMonths: 12 }],
            deficitCarries: false,
            protectedBy: [],
          },
          schedulingRules: [
            {
              kind: "requirement",
              id: "two-weeks",
              length: { amount: 2, unit: "weeks" },
            },
          ],
        },
      },
      sickness: {
        approval: false,
        backdating: "unlimited",
        counting: { per: "none", unit: "days" },
      },
      maternity: {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "arrival",
          unit: "calendarDays",
          allowance: 126,
          allowanceForSeveral: 140,
          window: {
            opensWeeksBefore: 10,
            closes: { count: 20, unit: "weeks" },
          },
          mostBlocks: null,
        },
      },
      paternity: {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "arrival",
          unit: "days",
          allowance: 10,
          allowanceForSeveral: null,
          window: { opensWeeksBefore: 0, closes: { count: 6, unit: "months" } },
          mostBlocks: null,
        },
      },
      bereavement: {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "occasion",
          unit: "days",
          proRate: false,
          gives: { allowance: 2, deadline: null, mostBlocks: null },
        },
      },
      marriage: "none",
    },
  },
  about: {
    annual:
      "Four calendar weeks, without public holidays, all of it after 6 months’ work.",
    sickness:
      "Recorded and not counted. No limit on the days off was confirmed.",
    maternity:
      "112 days, and 14 more for someone in a doctor’s care by week 12. Here everyone has the 14.",
    paternity: "Within 6 months of the birth.",
    bereavement: "For a spouse, parent, child or another close relative.",
  },
  sources: [
    {
      url: "https://likumi.lv/ta/en/en/id/26019-labour-law",
      what: "Labour Law, consolidated: ss 74 and 149 to 155",
      kind: "statute",
      checked,
    },
  ],
  cannotHold: [
    "Extra days for children go to each parent by the number and age of their children. They need an Adjustment each Leave year.",
    "The law gives those extra days as Working days. Annual leave is in calendar days here, so 3 become 5: enough for a weekend among them.",
    "By agreement, part of a year’s leave may move to the next. Here it always carries over, for a year.",
    "No leave for the Worker’s own wedding was found in the law.",
  ],
  forEachWorker: [
    "Has one or two children under 14: add a day of Annual leave each Leave year with an Adjustment.",
    "Has three or more children under 16, or a disabled child under 18: add 5 days of Annual leave each Leave year with an Adjustment.",
    "Does work with a special risk: add 5 days of Annual leave each Leave year with an Adjustment.",
    "Is under 18: they have a month. Add 3 days of Annual leave each Leave year with an Adjustment.",
    "Has complications in the pregnancy or at the birth of one child: add 14 days to their Maternity leave with an Adjustment.",
  ],
};
