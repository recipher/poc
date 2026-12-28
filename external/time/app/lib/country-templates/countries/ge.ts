import type { CountryTemplate } from "../template.ts";

/** The day each source here was opened. */
const checked = "2026-12-28";

/** Georgia’s statutory minimum. */
export const georgia: CountryTemplate = {
  country: "GE",
  version: 1,
  lawAsOf: "2027-01-01",
  grade: "fits",
  setup: {
    leaveYear: {
      from: "startDate",
      months: 0,
    },
    holidays: {
      kind: "fixed",
    },
    timesheet: null,
    entries: {
      annual: {
        approval: true,
        backdating: "none",
        counting: {
          per: "leaveYear",
          unit: "days",
          allowance: 24,
          proRate: false,
          wholeFirstYear: false,
          accrual: "upfront",
          waitingPeriod: {
            length: 11,
            unit: "months",
            variant: "creditedAtEnd",
          },
          carryOver: {
            tiers: [
              {
                cap: "unlimited",
                expiryMonths: 12,
              },
            ],
            deficitCarries: false,
            protectedBy: [],
          },
        },
      },
      sickness: {
        approval: false,
        backdating: "unlimited",
        counting: {
          per: "none",
          unit: "days",
        },
      },
      maternity: {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "arrival",
          unit: "calendarDays",
          allowance: 126,
          allowanceForSeveral: 143,
          window: {
            opensWeeksBefore: 21,
            closes: {
              count: 21,
              unit: "weeks",
            },
          },
          mostBlocks: null,
        },
      },
      paternity: "none",
      bereavement: "none",
      marriage: "none",
    },
  },
  about: {
    annual:
      "The law gives 24 working days whatever the week, so they aren’t pro-rated for someone who works fewer days.",
    sickness:
      "Recorded and not counted: the law sets no limit on the leave, only on when the job stops being protected.",
    maternity:
      "Shared out before and after the birth as she likes. 143 days for twins.",
  },
  sources: [
    {
      url: "https://matsne.gov.ge/en/document/view/1155567",
      what: "Labour Code, the official English text, its publication of 16 September 2026: arts. 31 to 38 and 46",
      kind: "statute",
      checked,
    },
  ],
  cannotHold: [
    "Everyone may take 15 working days a year unpaid. Give it a Type of its own.",
    "Either parent may take 604 days of parental leave, or 587 after a complicated birth or twins. Give it a Type of its own.",
    "The father may use maternity days the mother doesn’t.",
    "Leave may not be carried over two years running. Time carries it each year.",
  ],
  forEachWorker: [
    "Has a complicated birth: add 17 days to their Maternity leave with an Adjustment, for 143 in all.",
    "Works in arduous, harmful or hazardous conditions: add 8 days of Annual leave each Leave year with an Adjustment, for the law’s 10 calendar days.",
    "Takes over maternity days the mother didn’t use: record them under a Type of their own.",
    "Is under 18: their leave may not be carried over, so see that they take it in the year.",
  ],
};
