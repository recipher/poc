import type { CountryTemplate } from "../template.ts";

/** The day each source here was opened. */
const checked = "2026-12-28";

/** Iran’s statutory minimum. The Leave year starts at the Iranian New Year. */
export const iran: CountryTemplate = {
  country: "IR",
  version: 1,
  lawAsOf: "2027-01-01",
  grade: "fits",
  setup: {
    leaveYear: {
      day: 21,
      month: 3,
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
          allowance: 26,
          proRate: false,
          accrual: "monthly",
          waitingPeriod: "none",
          carryOver: {
            tiers: [
              {
                cap: 9,
                expiryMonths: null,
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
          allowance: 276,
          allowanceForSeveral: 366,
          window: {
            opensWeeksBefore: 9,
            closes: {
              count: 12,
              unit: "months",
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
          allowance: 14,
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
          unit: "days",
          proRate: false,
          gives: {
            allowance: 3,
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
      "The law gives a month with its four Fridays, which is applied as 26 working days. They aren’t reduced for a shorter week, as no rule for one was found.",
    sickness:
      "Recorded and not counted: the Labour Code sets no limit. The Social Security Organisation certifies it.",
    maternity:
      "9 months, or 12 for twins, in days. Up to 2 months may come before the birth.",
    paternity:
      "2 weeks, by the population law of 2013. Whether it binds private employers is disputed.",
    bereavement: "For a partner, parent or child.",
  },
  sources: [
    {
      url: "https://www.vertic.org/media/National%20Legislation/Iran/IR_Labor_Code.pdf",
      what: "Labour Code, in English: ss. 62 to 76",
      kind: "statute",
      checked,
    },
    {
      url: "https://davoudabadi.ir/page/7194230/ماده-17-قانون-حمایت-خانواده-جوانی-جمعیت",
      what: "Art. 17 of the family and youth law of 2021, in Persian: 9 and 12 months",
      kind: "secondary",
      checked,
    },
    {
      url: "https://www.sepidarsystem.com/blog/permission-to-leave",
      what: "In Persian: 26 working days, 9 to carry over, and fathers’ 2 weeks",
      kind: "secondary",
      checked,
    },
    {
      url: "https://vacationtracker.io/leave-laws/asia/iran/",
      what: "9 months in the private sector, and a view that fathers there have no leave",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    "The Code doesn’t say when the leave year starts. Here it’s 21 March, though the Iranian New Year is on 20 March in some years.",
    "How Thursdays are charged on a five-day week wasn’t found. Here they aren’t.",
    "Free trade zones have employment rules of their own, which weren’t checked.",
  ],
  forEachWorker: [
    "Does arduous or harmful work: the law gives 5 weeks. Add 4 days of Annual leave each Leave year with an Adjustment.",
    "Goes on Hajj: they may take a month of annual or unpaid leave for it, once.",
  ],
};
