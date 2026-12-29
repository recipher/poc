import type { CountryTemplate } from "../template.ts";

/** The day each source here was opened. */
const checked = "2026-12-28";

/** Bahrain’s statutory minimum, by Law 36 of 2012. */
export const bahrain: CountryTemplate = {
  country: "BH",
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
          allowance: 30,
          accrual: "monthly",
          waitingPeriod: {
            length: 12,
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
                amount: 6,
                unit: "days",
              },
            },
            {
              kind: "total",
              id: "fifteen-days",
              length: {
                amount: 15,
                unit: "days",
              },
            },
          ],
        },
      },
      sickness: {
        approval: false,
        backdating: "unlimited",
        counting: {
          per: "leaveYear",
          unit: "days",
          allowance: 55,
          proRate: false,
          wholeFirstYear: true,
          accrual: "upfront",
          waitingPeriod: {
            length: 3,
            unit: "months",
            variant: "creditedAtEnd",
          },
          carryOver: {
            tiers: [
              {
                cap: 205,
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
          unit: "calendarDays",
          allowance: 75,
          allowanceForSeveral: null,
          window: {
            opensWeeksBefore: 6,
            closes: {
              count: 11,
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
          unit: "days",
          allowance: 1,
          allowanceForSeveral: null,
          window: {
            opensWeeksBefore: 0,
            closes: {
              count: 1,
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
          dayCount: {
            days: "exceptHolidays",
          },
          proRate: false,
          gives: {
            cases: [
              {
                name: "Death of a wife, or of a relative",
                allowance: 5,
                deadline: null,
                mostBlocks: 1,
              },
              {
                name: "Death of a husband",
                allowance: 31,
                deadline: null,
                mostBlocks: 1,
              },
            ],
          },
        },
      },
      marriage: {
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
    },
  },
  about: {
    annual:
      "2.5 days a month, to take after a year. The law doesn’t say which days count: weekly rest days do here, and Holidays don’t. An employer who reads it as working days sets 30 Working days.",
    sickness:
      "15 days on full pay, 20 on half and 20 unpaid, after 3 months. Recorded in Working days, not pro-rated, as the law names no Unit.",
    maternity:
      "60 days paid and 15 unpaid. Nobody may work in the 40 days after the birth.",
    bereavement:
      "3 days for a relative to the fourth degree or a partner’s to the second. They’re 5 calendar days here, except Holidays, as the law names no Unit: enough for 3 Working days. A Muslim widow has a month.",
    marriage: "Once.",
  },
  sources: [
    {
      url: "https://www.lloc.gov.bh/FullEn/K3612.docx",
      what: "Labour Law 36 of 2012, in English: arts. 32, 58 to 60, 63, 65 and 67",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.tradearabia.com/news/MISC_234078.html",
      what: "A view of 2013 on weekends and holidays inside leave",
      kind: "secondary",
      checked,
    },
    {
      url: "https://wageindicator.org/ar-bh/work-in-bahrain/labour-law/annual-leave-and-holidays",
      what: "WageIndicator, in Arabic: annual leave",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    "Whether the 30 days are calendar or working days isn’t settled, and sources disagree. Have it reviewed.",
    "Changes since 2012 weren’t found, and weren’t ruled out.",
    "Only paid and half-paid sick days build up, to 240. Time can’t keep them apart from the unpaid ones, so all of them do here, which gives more.",
    "Marriage leave is once in a job. Time gives it for each marriage.",
    "Up to 6 days a year for something unforeseen come out of Annual leave, 2 at a time.",
    "The law gives the year’s Sickness whole. Time cuts it to a share for someone who leaves part-way through a Leave year.",
  ],
  forEachWorker: [
    "Is a non-Muslim widow: the law gives her 3 days, not the month. Take 26 from Bereavement leave with an Adjustment.",
    "Is a Muslim widow with no Annual leave left: she may finish her mourning, 3 months and 10 days, unpaid. Record it under a Type of its own.",
    "Has Annual leave that lapses: settle it with them, as the law has the balance settled every two years.",
    "Goes on Hajj: the law gives 14 working days after 5 years, once. Record it under a Type of its own.",
    "Leaves part-way through a Leave year: give them the whole of that year’s Sickness, not a share, with an Adjustment.",
  ],
};
