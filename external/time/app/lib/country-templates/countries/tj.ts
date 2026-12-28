import type { CountryTemplate } from "../template.ts";

/** The day each source here was opened. */
const checked = "2026-12-28";

/** Tajikistan’s statutory minimum, by the Labour Code of 2016. */
export const tajikistan: CountryTemplate = {
  country: "TJ",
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
          unit: "calendarDays",
          dayCount: {
            days: "exceptHolidays",
          },
          allowance: 24,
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
          allowance: 140,
          allowanceForSeveral: 180,
          window: {
            opensWeeksBefore: 10,
            closes: {
              count: 26,
              unit: "weeks",
            },
          },
          mostBlocks: 1,
        },
      },
      paternity: {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "arrival",
          unit: "calendarDays",
          allowance: 7,
          allowanceForSeveral: null,
          window: {
            opensWeeksBefore: 0,
            closes: {
              count: 3,
              unit: "months",
            },
          },
          mostBlocks: 1,
        },
      },
      bereavement: {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "occasion",
          unit: "calendarDays",
          proRate: false,
          gives: {
            allowance: 7,
            deadline: null,
            mostBlocks: 1,
          },
        },
      },
      marriage: {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "occasion",
          unit: "calendarDays",
          proRate: false,
          gives: {
            allowance: 7,
            deadline: null,
            mostBlocks: 1,
          },
        },
      },
    },
  },
  about: {
    annual:
      "After 11 months in the first year. Leave put off is used within a year.",
    sickness:
      "Recorded and not counted: no limit on the leave was found in the law.",
    maternity:
      "70 days before the birth and 70 after, 110 after for twins. It’s given whole, whenever the baby comes.",
    paternity: "Unpaid, for the birth of a child. The mother may take it too.",
    bereavement: "Unpaid, for a relative.",
    marriage: "Unpaid.",
  },
  sources: [
    {
      url: "https://prg.kz/m/amp/document/31960488/5/890000/",
      what: "Labour Code in Russian: arts. 92 to 118",
      kind: "statute",
      checked,
    },
    {
      url: "https://prg.kz/m/amp/document/31960488/8/2210000",
      what: "Labour Code: arts. 223 and 224",
      kind: "statute",
      checked,
    },
  ],
  cannotHold: [
    "Leave to care for a child until they’re 18 months old, and then to 3, isn’t in this Policy. Give it a Type of its own.",
    "Jobs on a government list earn up to 10 more days with long service. Who is on it wasn’t checked.",
  ],
  forEachWorker: [
    "Has a complicated birth: add 16 days to their Maternity leave with an Adjustment, for 156 in all.",
    "Works in harmful, heavy or special conditions, a hard climate or irregular hours, or has a job with leave for long service: look up the additional days and add them to Annual leave with an Adjustment.",
  ],
};
