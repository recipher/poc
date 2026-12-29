import type { CountryTemplate } from "../template.ts";

/** The day each source here was opened. */
const checked = "2026-12-28";

/** Lebanon’s statutory minimum, by the Labour Code of 1946. */
export const lebanon: CountryTemplate = {
  country: "LB",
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
          allowance: 15,
          proRate: false,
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
          unit: "calendarDays",
          allowance: 31,
          steps: {
            countFrom: "reachedIn",
            list: [
              {
                months: 24,
                allowance: 62,
              },
              {
                months: 48,
                allowance: 92,
              },
              {
                months: 72,
                allowance: 123,
              },
              {
                months: 120,
                allowance: 153,
              },
            ],
          },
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
            opensWeeksBefore: 9,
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
            allowance: 2,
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
      "After a year. The law doesn’t say how the days count: they’re Working days here, not pro-rated for someone who works fewer days a week. In the second year they’re earned month by month, sooner than the law asks.",
    sickness:
      "A month a year after 3 months’ service, 2 after 2 years, 3 after 4, 4 after 6 and 5 after 10, half of each on full pay.",
    maternity: "Before and after the birth.",
    bereavement: "For a parent, partner, child, grandchild or grandparent.",
  },
  sources: [
    {
      url: "https://www.mohamah.net/law/?p=107708",
      what: "Labour Code in Arabic: arts. 38 to 43",
      kind: "statute",
      checked,
    },
    {
      url: "https://wageindicator.org/ar-lb/work-in-lebanon/labour-law/annual-leave-and-holidays",
      what: "WageIndicator, in Arabic: holidays inside leave, and keeping leave for two years",
      kind: "secondary",
      checked,
    },
    {
      url: "https://carnegieendowment.org/middle-east/diwan/2025/10/lebanons-maternity-leave-gap",
      what: "10 weeks is the maternity law in force",
      kind: "secondary",
      checked,
    },
    {
      url: "https://www.NRC.no/globalassets/pdf/guidelines/guide-to-employment-rights/lebanon-employment-rights-guide---english.pdf",
      what: "Sick leave, and the ministry’s model rules",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    "The two years to use unused leave come from a guide, not the Code, which says nothing.",
    "The article that made maternity leave 10 weeks was read only in others’ accounts. They date it to 2012 or 2014.",
    "An employer may cut Annual leave to 8 days for someone off sick for over a month. Here it never is.",
    "The ministry’s model rules give 17, 19 and 21 days after 5, 10 and 15 years. They aren’t the law, so they aren’t here.",
    "The law gives the year’s Sickness whole. Time cuts it to a share for someone who leaves part-way through a Leave year.",
  ],
  forEachWorker: [
    "Is bound by internal rules or a collective agreement: check them for more Annual leave with service.",
    "Leaves part-way through a Leave year: give them the whole of that year’s Sickness, not a share, with an Adjustment.",
  ],
};
