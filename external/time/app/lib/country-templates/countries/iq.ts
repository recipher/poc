import type { CountryTemplate } from "../template.ts";

/** The day each source here was opened. */
const checked = "2026-12-28";

/** Iraq’s statutory minimum, by Labour Law 37 of 2015. */
export const iraq: CountryTemplate = {
  country: "IQ",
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
                allowance: 28,
              },
              {
                months: 240,
                allowance: 31,
              },
              {
                months: 300,
                allowance: 34,
              },
              {
                months: 360,
                allowance: 37,
              },
              {
                months: 420,
                allowance: 40,
              },
              {
                months: 480,
                allowance: 43,
              },
              {
                months: 540,
                allowance: 46,
              },
              {
                months: 600,
                allowance: 49,
              },
            ],
          },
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
          per: "leaveYear",
          unit: "calendarDays",
          dayCount: {
            days: "exceptHolidays",
          },
          allowance: 30,
          wholeFirstYear: true,
          accrual: "upfront",
          waitingPeriod: "none",
          carryOver: {
            tiers: [
              {
                cap: 150,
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
          allowance: 14,
          allowanceForSeveral: null,
          window: {
            opensWeeksBefore: 8,
            closes: {
              count: 14,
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
          unit: "calendarDays",
          dayCount: {
            days: "exceptHolidays",
          },
          proRate: false,
          gives: {
            cases: [
              {
                name: "Death of a wife, or of a relative",
                allowance: 7,
                deadline: null,
                mostBlocks: 1,
              },
              {
                name: "Death of a husband",
                allowance: 130,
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
            cases: [
              {
                name: "Their own marriage",
                allowance: 5,
                deadline: null,
                mostBlocks: 1,
              },
              {
                name: "Marriage of their child",
                allowance: 1,
                deadline: null,
                mostBlocks: 1,
              },
            ],
          },
        },
      },
    },
  },
  about: {
    annual:
      "21 days for each year worked, and 2 more after 5 years, 2 after 10 and 3 every 5 years from then. Weekly rest days count, as the law leaves out only Holidays.",
    sickness: "30 days a year, building up to 180.",
    maternity: "Up to 8 weeks before the birth and at least 6 after.",
    bereavement:
      "5 days for a parent, child, brother, sister or partner’s parent. They’re 7 calendar days here, except Holidays, as the law names no Unit: enough for 5 Working days. A widow has 130 days.",
  },
  sources: [
    {
      url: "https://cm1.qu.edu.iq/wp-content/uploads/sites/44/2022/10/قانون-العمل-رقم-37-لسنة-2015.pdf",
      what: "Labour Law 37 of 2015, in Arabic: arts. 74 to 89. Its digits are garbled, so the amounts were read from the words",
      kind: "statute",
      checked,
    },
    {
      url: "https://wageindicator.org/ar-iq/work-in-iraq/labour-law/annual-leave-and-holidays",
      what: "WageIndicator, in Arabic: annual leave",
      kind: "secondary",
      checked,
    },
    {
      url: "https://www.iraq-businessnews.com/wp-content/uploads/2026/03/KRG-Job-Creation-and-Workers-Rights-in-the-Kurdistan-Region.pdf",
      what: "Annual and sick leave in the Kurdistan Region",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    "That the days for service add up, to 23, 25 and 28, is the generous reading of art. 75.",
    "A medical body may set maternity leave of up to 9 months for a difficult birth, twins or an illness.",
    "The Kurdistan Region still follows Law 71 of 1987, with 20 days of annual leave. Its maternity leave wasn’t checked.",
    "With the employer’s consent, a mother may take up to a year unpaid.",
    "The law gives the year’s Sickness whole. Time cuts it to a share for someone who leaves part-way through a Leave year.",
  ],
  forEachWorker: [
    "Works in hazardous, exhausting or harmful conditions: add 9 days of Annual leave each Leave year with an Adjustment, for 30 in all.",
    "Has a difficult birth or twins: add the weeks the medical body sets, up to 9 months in all, to their Maternity leave with an Adjustment that also makes its Window close later.",
    "Has their baby after the due date: add the days it was late, in whole weeks, to their Maternity leave with an Adjustment.",
    "Works in the Kurdistan Region: check their maternity leave first.",
    "Goes on Hajj: the law gives unpaid leave for it, once. Record it under a Type of its own.",
    "Leaves part-way through a Leave year: give them the whole of that year’s Sickness, not a share, with an Adjustment.",
  ],
};
