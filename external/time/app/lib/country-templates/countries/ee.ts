import type { CountryTemplate } from "../template.ts";

/** The day each source here was opened. */
const checked = "2026-12-28";

/** Estonia’s statutory minimum. */
export const estonia: CountryTemplate = {
  country: "EE",
  version: 1,
  lawAsOf: "2027-01-01",
  grade: "fits",
  setup: {
    leaveYear: { day: 1, month: 1 },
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
            protectedBy: [
              { typeId: "maternity", expiryMonths: null },
              { typeId: "paternity", expiryMonths: null },
            ],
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
          allowance: 100,
          allowanceForSeveral: null,
          window: {
            opensWeeksBefore: 10,
            closes: { count: 15, unit: "weeks" },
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
          allowance: 30,
          allowanceForSeveral: null,
          window: { opensWeeksBefore: 5, closes: { count: 3, unit: "years" } },
          mostBlocks: null,
        },
      },
      bereavement: {
        approval: true,
        backdating: "unlimited",
        counting: { per: "none", unit: "days" },
      },
      marriage: {
        approval: true,
        backdating: "unlimited",
        counting: { per: "none", unit: "days" },
      },
    },
  },
  about: {
    annual:
      "Public holidays aren’t counted. A new Worker has their share of the year, after 6 months’ work.",
    sickness:
      "Recorded and not counted. No limit on the days off was confirmed.",
    maternity: "It may start 70 days before the due date.",
    paternity:
      "From 30 days before the due date until the child is 3, at once or in parts.",
    bereavement:
      "The law gives reasonable time off, paid, and no figure, so the days are recorded and not counted.",
    marriage:
      "The law gives reasonable time off, paid, and no figure, so the days are recorded and not counted.",
  },
  sources: [
    {
      url: "https://www.riigiteataja.ee/public-api/api/v1/akt/103072026035/blob-html",
      what: "Employment Contracts Act, in force from 1 October 2026: ss 38, 42, 54 to 60, 68 and 69",
      kind: "statute",
      checked,
    },
  ],
  cannotHold: [
    "The year a Worker has to take unused leave stops while they’re on maternity, paternity, adoption or parental leave, or in national service. Time keeps only the days Maternity and Paternity leave covered.",
    "Parental leave, child leave and study leave aren’t in this Policy. Give each a Type of its own.",
  ],
  forEachWorker: [
    "Is under 18, or has reduced capacity for work: add 7 days of Annual leave each Leave year with an Adjustment.",
    "Starts Maternity leave later than 70 days before the due date: the law shortens it by those days. Take them off with an Adjustment if you don’t want to give them.",
    "Misses Annual leave because of parental or adoption leave or national service: make up what lapses with an Adjustment.",
  ],
};
