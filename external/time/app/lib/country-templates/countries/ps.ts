import type { CountryTemplate } from "../template.ts";

/** The day each source here was opened. */
const checked = "2026-12-28";

/** Palestine’s statutory minimum, by Labour Law 7 of 2000. */
export const palestine: CountryTemplate = {
  country: "PS",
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
          allowance: 14,
          steps: {
            countFrom: "reachedIn",
            list: [
              {
                months: 60,
                allowance: 21,
              },
            ],
          },
          wholeFirstYear: false,
          accrual: "upfront",
          waitingPeriod: "none",
          carryOver: {
            tiers: [
              {
                cap: "unlimited",
                expiryMonths: 24,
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
          per: "leaveYear",
          unit: "days",
          allowance: 28,
          proRate: false,
          wholeFirstYear: true,
          accrual: "upfront",
          waitingPeriod: "none",
          carryOver: {
            tiers: [
              {
                cap: null,
                expiryMonths: null,
              },
            ],
            deficitCarries: false,
            protectedBy: [],
          },
        },
      },
      maternity: {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "arrival",
          unit: "weeks",
          allowance: 10,
          allowanceForSeveral: null,
          window: {
            opensWeeksBefore: 4,
            closes: {
              count: 10,
              unit: "weeks",
            },
          },
          mostBlocks: 1,
        },
      },
      paternity: "none",
      bereavement: {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "occasion",
          unit: "days",
          proRate: false,
          gives: {
            allowance: 3,
            deadline: null,
            mostBlocks: 1,
          },
        },
      },
      marriage: "none",
    },
  },
  about: {
    annual:
      "2 weeks a year, and 3 after 5 years. Holidays inside it don’t use any.",
    sickness:
      "14 days on full pay and 14 on half. Recorded in Working days, not pro-rated, as the law names no Unit.",
    maternity:
      "At least 6 weeks of it after the birth. The law asks for 180 days’ work first, and here nobody has to wait.",
    bereavement: "For a relative to the second degree.",
  },
  sources: [
    {
      url: "https://faolex.fao.org/docs/pdf/pal228232E.pdf",
      what: "Labour Law 7 of 2000, in English: arts. 73 to 79 and 103",
      kind: "statute",
      checked,
    },
  ],
  cannotHold: [
    "Whether and how the law is applied in Gaza wasn’t confirmed. Nor were changes in 2025 or 2026 ruled out.",
    "Up to 10 days a year for something urgent come out of Annual leave, 3 at a time.",
    "The law gives the year’s Sickness whole. Time cuts it to a share for someone who leaves part-way through a Leave year.",
  ],
  forEachWorker: [
    "Does hazardous or unhealthy work, with under 5 years’ service: add 7 days of Annual leave each Leave year with an Adjustment.",
    "Goes on a workers’ education course: the law gives a week a year. Record it under a Type of its own.",
    "Goes on Hajj: the law gives at least 2 weeks after 5 years, once. Record it under a Type of its own.",
    "Works in East Jerusalem: check whether Israeli law holds for them.",
    "Leaves part-way through a Leave year: give them the whole of that year’s Sickness, not a share, with an Adjustment.",
  ],
};
