import type { CountryTemplate } from "../template.ts";

const checked = "2026-12-30";

/** Mainland Tanzania’s statutory minimum, by the Employment and Labour Relations Act. */
export const tanzania: CountryTemplate = {
  country: "TZ",
  version: 1,
  lawAsOf: "2027-01-01",
  grade: "workaround",
  setup: {
    leaveYear: { from: "startDate", months: 0 },
    holidays: { kind: "fixed" },
    timesheet: null,
    entries: {
      annual: {
        approval: true,
        backdating: "none",
        counting: {
          per: "leaveYear",
          unit: "calendarDays",
          allowance: 28,
          accrual: "monthly",
          waitingPeriod: {
            length: 6,
            unit: "months",
            variant: "creditedAtEnd",
          },
          carryOver: {
            tiers: [{ cap: "unlimited", expiryMonths: null }],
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
          allowance: 126,
          wholeFirstYear: true,
          wholeLastYearFrom: "first",
          accrual: "upfront",
          waitingPeriod: {
            length: 6,
            unit: "months",
            variant: "creditedAtEnd",
          },
          carryOver: {
            tiers: [{ cap: null, expiryMonths: null }],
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
          allowance: 84,
          allowanceForSeveral: 100,
          window: { opensWeeksBefore: 4, closes: { count: 16, unit: "weeks" } },
          mostBlocks: 1,
        },
      },
      paternity: {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "arrival",
          unit: "calendarDays",
          allowance: 3,
          allowanceForSeveral: null,
          window: { opensWeeksBefore: 0, closes: { count: 2, unit: "weeks" } },
          mostBlocks: null,
        },
      },
      bereavement: {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "leaveYear",
          unit: "calendarDays",
          allowance: 4,
          wholeFirstYear: true,
          wholeLastYearFrom: "first",
          accrual: "upfront",
          waitingPeriod: {
            length: 6,
            unit: "months",
            variant: "creditedAtEnd",
          },
          carryOver: {
            tiers: [{ cap: null, expiryMonths: null }],
            deficitCarries: false,
            protectedBy: [],
          },
        },
      },
      marriage: "none",
    },
  },
  about: {
    annual:
      "28 days in a row for each 12 months of service, with rest days and Holidays inside them counted (ss.30 and 31). Paid leave of every kind needs 6 months’ service (s.29).",
    sickness:
      "The law gives 126 days, rest days counted, for each 36 months of service: 63 on full pay and 63 on half, with a medical certificate (ss.30 and 32). Here they come every year, so nobody has fewer than the law still owes.",
    maternity:
      "84 days, or 100 for two or more children, from 4 weeks before the expected date (s.33).",
    paternity:
      "3 days, taken within 7 days of the birth (s.34). The Window here is a week longer, for leave that starts on the last of those days.",
    bereavement:
      "One amount for the death of a spouse, child, parent, grandparent, grandchild, brother or sister, and for a child’s sickness (s.34). The law gives 4 days for each 36 months; here they come every year. Don’t add a second Type for a sick child.",
  },
  sources: [
    {
      url: "https://www.tanzanialaws.com/employment-and-labour-relations-act/",
      what: "Employment and Labour Relations Act, Chapter 366, with changes to 2021, on a private legal site: ss.2, 24, 29 to 34 and 44",
      kind: "statute",
      checked,
    },
    {
      url: "https://fbattorneys.co.tz/wp-content/uploads/2025/03/ACT-NO.4-OF-2025-THE-LABOUR-LAWS-AMENDMENTS-ACT-2025-1.pdf",
      what: "Labour Laws (Amendments) Act 4 of 2025, the Gazette of 14 March 2025, on a law firm’s site: ss.8 to 10, premature births and unpaid leave",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.tanzaniainvest.com/wp-content/uploads/2025/10/GN-NO.-605A-OF-2025-THE-LABOUR-INSTITUTIONS-MINIMUM-WAGE-FOR-PRIVATE-SECTOR-ORDER-2025-5.pdf",
      what: "Private sector wage order, Government Notice 605A of 2025, on a news site: a travel allowance for leave, and no more days",
      kind: "statute",
      checked,
    },
    {
      url: "https://wageindicator.org/en-tz/work-in-tanzania/labour-law/maternity-and-work",
      what: "WageIndicator, April 2026: 84 and 100 days, and the rule for premature births",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    "Sick leave runs over 36 months, longer than Time can count. Here someone could have 378 days in that time, not 126.",
    "Zanzibar has an employment law of its own, the Employment Act 11 of 2005, and this one doesn’t apply there (s.2). Its text couldn’t be opened. Give Accounts in Zanzibar a Policy of their own.",
    "The 4 days for a death or a sick child, and the 3 for a father, are for each 36 months, however many deaths or births there are. Time gives them every year, and for each birth.",
    "Maternity leave is owed for four births with one employer. Time gives it for every one.",
    "Annual leave must be taken within 6 months of the year’s end, or 12 if the Worker agrees and the work calls for it. Time doesn’t check that, and never lets it lapse.",
    "Paid leave given for other reasons at the Worker’s own request may come off the 28 days (s.31). Time doesn’t take it off by itself.",
    "An employer may agree to unpaid leave of up to 30 days (s.34A). It isn’t a right, so it isn’t here.",
    "The Act was read with its changes to 2021, and then the Act of 2025. The newest official edition couldn’t be opened.",
    "Seasonal staff may have paid leave before 6 months’ service. Here everyone waits.",
  ],
  forEachWorker: [
    "Leaves in their first 6 months: the law pays the Annual leave they’ve earned in any unfinished year (s.44), but Time shows none before then. Add 1 day for every 13 worked with an Adjustment (s.31). Section 29 gives no paid leave before 6 months, so some employers may read it as nothing due.",
    "Has a premature baby: she’s due the days from the birth to the 40th week of pregnancy, and then her 84 or 100. Add those days to her Maternity leave with an Adjustment that also makes its Window close later. For the father, add 4 days to his Paternity leave, as he has 7 (ss.33 and 34).",
    "Loses a child within a year of the birth: she’s due 84 more days. Add them to her Maternity leave with an Adjustment that also makes its Window close later (s.33).",
    "Must start Maternity leave more than 4 weeks before the birth, by a medical certificate: open its Window earlier with an Adjustment.",
    "Took Sickness, or leave for a death or a sick child, earlier in the same 36 months: to hold them to the law’s amount, take what they used off each new Leave year with a negative Adjustment. Without it they only have more.",
    "Takes paid leave for another reason that you count towards the 28 days: subtract it from their Annual leave with an Adjustment.",
  ],
};
