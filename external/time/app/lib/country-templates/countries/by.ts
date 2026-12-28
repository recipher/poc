import type { CountryTemplate } from "../template.ts";

/** The day each source here was opened. */
const checked = "2026-12-28";

/** Belarus’s statutory minimum. */
export const belarus: CountryTemplate = {
  country: "BY",
  version: 1,
  lawAsOf: "2027-01-01",
  grade: "fits",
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
          allowance: 24,
          wholeFirstYear: false,
          accrual: "upfront",
          waitingPeriod: {
            length: 6,
            unit: "months",
            variant: "creditedAtEnd",
          },
          carryOver: {
            tiers: [{ cap: "unlimited", expiryMonths: null }],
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
          unit: "calendarDays",
          allowance: 14,
          allowanceForSeveral: null,
          window: { opensWeeksBefore: 0, closes: { count: 6, unit: "months" } },
          mostBlocks: 1,
        },
      },
      bereavement: "none",
      marriage: "none",
    },
  },
  about: {
    annual:
      "The whole year’s leave after 6 months’ work. Public holidays aren’t counted. Unused days are kept for good.",
    sickness:
      "Recorded and not counted. No limit on the days off was confirmed.",
    maternity:
      "70 days before the birth and 56 after, 70 after for more than one child, given in full whatever the date of the birth.",
    paternity:
      "Unpaid, for the father or stepfather, in one go within 6 months of the birth.",
  },
  sources: [
    {
      url: "https://pravo.by/document/?guid=3871&p0=hk9900296",
      what: "Labour Code, consolidated: arts 151, 155, 166, 170, 174, 184, 186 and 190",
      kind: "statute",
      checked,
    },
  ],
  cannotHold: [
    "Some Workers, such as those under 18, may take leave before 6 months’ work. Time warns, and an approver can still approve it.",
    "Days for a wedding or a relative’s death come only from the employer or a collective agreement. Give them a Type of their own if yours do.",
    "Extra leave for hard conditions, irregular hours or long service, and more leave for some professions, aren’t in this Policy.",
  ],
  forEachWorker: [
    "Has complications at the birth: add 14 days to their Maternity leave with an Adjustment.",
    "Lives or works in land contaminated with radiation: add 20 days to their Maternity leave with an Adjustment.",
    "Has a right to longer or extra Annual leave: add it each Leave year with an Adjustment.",
  ],
};
