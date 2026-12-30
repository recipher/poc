import { cutForPartTimers } from "../part-timers.ts";
import type { CountryTemplate } from "../template.ts";

const checked = "2026-12-28";

export const bulgaria: CountryTemplate = {
  country: "BG",
  version: 2,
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
          unit: "days",
          allowance: 20,
          proRate: true,
          wholeFirstYear: false,
          accrual: "upfront",
          waitingPeriod: "none",
          carryOver: {
            tiers: [{ cap: "unlimited", expiryMonths: 24 }],
            deficitCarries: false,
            protectedBy: [],
          },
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
          unit: "weeks",
          allowance: 59,
          allowanceForSeveral: null,
          window: {
            opensWeeksBefore: 7,
            closes: { count: 14, unit: "months" },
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
          allowance: 15,
          allowanceForSeveral: null,
          window: { opensWeeksBefore: 0, closes: { count: 3, unit: "months" } },
          mostBlocks: 1,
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
      marriage: {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "occasion",
          unit: "days",
          proRate: false,
          gives: { allowance: 2, deadline: null, mostBlocks: null },
        },
      },
    },
  },
  about: {
    annual: "Unused days lapse 2 years after the end of their year.",
    sickness:
      "Recorded and not counted. No limit on the days off was confirmed.",
    maternity:
      "410 days for each child, rounded up to weeks as that’s more days than Time takes. 45 of them are before the birth.",
    paternity:
      "From the day the child leaves hospital. The law says “15-day”, read as calendar days in one go, as for the mother’s leave.",
    bereavement:
      "For a parent, child, spouse, brother, sister, spouse’s parent or another relative in the direct line.",
  },
  sources: [
    {
      url: "https://lex.bg/laws/ldoc/1594373121",
      what: "Labour Code, consolidated: arts 155, 157, 163, 164в, 168, 173, 176, 176а, 305 and 319",
      kind: "statute",
      checked,
    },
  ],
  cannotHold: [
    "In a first job, leave can be taken only after 4 months’ work. Time doesn’t hold a new Worker to it.",
    "A father’s further 2 months, until the child is 8, aren’t in this Policy. Give them a Type of their own.",
    "After 6 months the mother’s leave may pass to the father or a grandparent.",
    "Childcare leave after the 410 days, until the child is 2, isn’t in this Policy.",
  ],
  forEachWorker: [
    `Is under 18, or turns 18 in the year: add 6 days of Annual leave with a Yearly addition. Its last Leave year is the one in which they turn 18. ${cutForPartTimers}`,
    `Has lost half or more of their capacity for work: add 6 days of Annual leave with a Yearly addition. ${cutForPartTimers}`,
    "Has a child who stays in hospital after the birth: make the father’s Paternity leave Window close later with an Adjustment.",
    "Takes over part of the mother’s leave: record it under a Type of its own.",
  ],
};
