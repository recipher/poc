import type { CountryTemplate } from "../template.ts";

const checked = "2026-12-28";

/** Uzbekistan’s statutory minimum, by the Labour Code of 2022. */
export const uzbekistan: CountryTemplate = {
  country: "UZ",
  version: 2,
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
          unit: "calendarDays",
          dayCount: {
            days: "exceptHolidays",
          },
          allowance: 21,
          steps: {
            countFrom: "reachedIn",
            list: [
              {
                months: 60,
                allowance: 23,
              },
              {
                months: 120,
                allowance: 25,
              },
              {
                months: 180,
                allowance: 27,
              },
              {
                months: 240,
                allowance: 29,
              },
            ],
          },
          wholeFirstYear: false,
          accrual: "upfront",
          waitingPeriod: {
            length: 6,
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
          schedulingRules: [
            {
              kind: "requirement",
              id: "one-part",
              length: {
                amount: 2,
                unit: "weeks",
              },
            },
          ],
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
          allowanceForSeveral: 140,
          window: {
            opensWeeksBefore: 10,
            closes: {
              count: 20,
              unit: "weeks",
            },
          },
          mostBlocks: 1,
        },
      },
      paternity: "none",
      bereavement: "none",
      marriage: "none",
    },
  },
  about: {
    annual:
      "2 more days for every 5 years with the employer or in the trade, up to 8. After 6 months in the first year.",
    sickness:
      "Recorded and not counted: 182 days a year is a limit on sick pay, not on the leave.",
    maternity:
      "70 days before the birth and 56 after, 70 after for twins. It’s given whole, whenever the baby comes.",
  },
  sources: [
    {
      url: "https://lex.uz/ru/docs/6257291",
      what: "Labour Code in Russian: arts. 217 to 233 and 404",
      kind: "statute",
      checked: "2026-12-31",
    },
    {
      url: "https://www.ey.com/en_uz/technical/tax-alerts/2026/02/uzbekistan-legislative-updates-payroll-labor-december-2025-january-2026",
      what: "Sick pay in 2026",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    "Only what’s over 14 days may be put off to the next year. Here all of it carries over, so that nobody loses leave.",
    "Small businesses the law calls microfirms have rules of their own for the days for service, which weren’t checked.",
    "Leave to care for a child until they’re 2, and then to 3, isn’t in this Policy. Give it a Type of its own.",
  ],
  forEachWorker: [
    "Worked in the same trade before: set their Service date earlier by those years, so their extra days come sooner.",
    "Is under 18, or has a disability of group 1 or 2: add 9 days of Annual leave with a Yearly addition. For someone under 18, its last Leave year is the one in which they turn 18.",
    "Has a complicated birth: add 14 days to their Maternity leave with an Adjustment, for 140 in all.",
    "Works in harmful conditions or a hard climate: look up the additional leave for their job and add it to Annual leave with a Yearly addition.",
  ],
};
