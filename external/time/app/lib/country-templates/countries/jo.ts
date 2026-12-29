import type { CountryTemplate } from "../template.ts";

/** The day each source here was opened. */
const checked = "2026-12-28";

/** Jordan’s statutory minimum, by the Labour Law of 1996. */
export const jordan: CountryTemplate = {
  country: "JO",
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
          proRate: false,
          wholeFirstYear: false,
          accrual: "upfront",
          waitingPeriod: "none",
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
              kind: "shortestBlock",
              length: {
                amount: 2,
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
          unit: "calendarDays",
          allowance: 90,
          allowanceForSeveral: null,
          window: {
            opensWeeksBefore: 7,
            closes: {
              count: 13,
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
          allowance: 3,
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
      marriage: "none",
    },
  },
  about: {
    annual:
      "21 days after 5 years with the same employer. The law leaves out Holidays and weekly days off, so the days aren’t pro-rated for someone who works fewer.",
    sickness:
      "14 days, and 14 more in hospital or on a medical committee’s report. Recorded in Working days, not pro-rated, as the law names no Unit.",
    maternity:
      "The law in force gives 10 weeks, at least 6 of them after the birth. A bill the lower house passed in March 2025 gives 90 days, so here everyone has them.",
    paternity: "Within 3 months of the birth here. The law sets no time.",
    bereavement:
      "For a parent, partner or child. It’s in the same bill, and not in the law in force that was read.",
  },
  sources: [
    {
      url: "https://jordan-lawyer.com/2010/07/09/jordan-labor-law/",
      what: "Labour Law in Arabic, on a law firm’s site as the text to 2026: art. 70 still gives 10 weeks",
      kind: "secondary",
      checked,
    },
    {
      url: "https://www.lawinjordan.com/%D9%82%D8%A7%D9%86%D9%88%D9%86-%D8%A7%D9%84%D8%B9%D9%85%D9%84-%D8%A7%D9%84%D8%A7%D8%B1%D8%AF%D9%86%D9%8A/",
      what: "Labour Law in Arabic, on another’s: arts. 61 to 70",
      kind: "secondary",
      checked,
    },
    {
      url: "https://antislaverylaw.ac.uk/wp-content/uploads/2019/08/Jordan-LABOUR-CODE.pdf",
      what: "Labour Code, in English: s. 65",
      kind: "statute",
      checked,
    },
    {
      url: "https://en.royanews.tv/news/58055/Jordan-extends-maternity-leave-to-90-days-in-new-labor-law-amendments",
      what: "The bill of 2025",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    "No sign was found that the bill of 2025 is in force. Someone who wants the law as it was read sets 70 days of Maternity leave and no Bereavement leave.",
    "The second 14 sick days are only for hospital or a medical committee’s report. Here everyone has 28, which gives more.",
    "The law doesn’t say whether its leave year is the calendar year or the year of service.",
    "In a business of 10 or more, a mother may take up to a year unpaid. Give it a Type of its own.",
    "The law gives the year’s Sickness whole. Time cuts it to a share for someone who leaves part-way through a Leave year.",
  ],
  forEachWorker: [
    "Goes on Hajj: the law gives 14 days after 5 years, once. Record it under a Type of its own.",
    "Goes on a workers’ education course the ministry has approved: the law gives 14 days a year. Record it under a Type of its own.",
    "Leaves part-way through a Leave year: give them the whole of that year’s Sickness, not a share, with an Adjustment.",
  ],
};
