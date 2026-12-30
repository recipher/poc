import type { CountryTemplate } from "../template.ts";

const checked = "2026-12-30";

export const kenya: CountryTemplate = {
  country: "KE",
  version: 1,
  lawAsOf: "2027-01-01",
  grade: "fits",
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
          unit: "days",
          allowance: 21,
          proRate: false,
          accrual: "monthly",
          waitingPeriod: "none",
          carryOver: {
            tiers: [{ cap: "unlimited", expiryMonths: 18 }],
            deficitCarries: false,
            protectedBy: [],
          },
          schedulingRules: [
            {
              kind: "requirement",
              id: "two-weeks",
              length: { amount: 2, unit: "weeks" },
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
          allowance: 45,
          proRate: false,
          wholeFirstYear: true,
          wholeLastYearFrom: "first",
          accrual: "upfront",
          waitingPeriod: {
            length: 2,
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
          allowance: 92,
          allowanceForSeveral: null,
          window: {
            opensWeeksBefore: 14,
            closes: { count: 6, unit: "months" },
          },
          mostBlocks: null,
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
          window: { opensWeeksBefore: 4, closes: { count: 6, unit: "months" } },
          mostBlocks: null,
        },
      },
      bereavement: "none",
      marriage: "none",
    },
  },
  about: {
    annual:
      "Earned at 1¾ days a month, and owed on leaving after two months (s.28 of the Employment Act). The Act has two weeks in a row taken in the year itself, unless agreed otherwise, so days can be taken as they’re earned. The rest is to be taken within 18 months of the year’s end.",
    sickness:
      "The general wage order gives 30 days on full pay and then 15 on half pay in each 12 months of service, after two months, with a certificate (para. 12). The Employment Act alone gives 7 and 7 (s.30). The more generous applies. The order says only “days”: they’re Working days here, which never give less.",
    maternity:
      "Three months (s.29). 92 calendar days is the longest three months can be. The law doesn’t say when it may start, so the Window is wide.",
    paternity:
      "Two weeks (s.29(8)). The law doesn’t say when, so here it’s from 4 weeks before the birth to 6 months after.",
  },
  sources: [
    {
      url: "https://repository.org.countyassembliesforum.org/repository/documents/employment-act-no11-of-2007-revised-2022-2022/preview/",
      what: "Employment Act 2007, the National Council for Law Reporting’s edition of 2022, on another site: ss.28 to 30",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.asi.it/wp-content/uploads/2022/11/2_Labour-Institutions-Act.pdf",
      what: "Labour Institutions Act with its wage orders, edition of 2012, on another site: the Regulation of Wages (General) Order, paras. 2, 9, 11, 12 and 13, and the orders for single industries",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.grantthornton.co.ke/globalassets/1.-member-firms/kenya/insights/pdf/wages-guide-2026.pdf",
      what: "Legal Notice 95 of 2026, as a firm of accountants reprints it: the general wage order is still in force, and only its table of wages changed",
      kind: "statute",
      checked,
    },
    {
      url: "https://labour.go.ke/sites/default/files/2023-05/Employment%20%28Amendment%29%20Act%2C%202021.pdf",
      what: "Employment (Amendment) Act 2021: a month’s leave before an adoption",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.afriwise.com/blog/the-breastfeeding-mothers-act-2024-what-the-new-law-means-for-working-mothers-employers-and-the-public",
      what: "The Breastfeeding Mothers Act, signed in November 2026: breaks, not leave",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    "Wage orders for single industries give more: 24 Working days of Annual leave in hotels and catering, 26 in private security and in building, 23 in electrical contracting and 25 there after 6 years, and 25 in motor engineering after 10. Several give more Sickness too. Give those Accounts a Policy of their own.",
    "Farm work has a wage order of its own, with 60 days of Sickness a year after one month. Give those Accounts a Policy of their own.",
    "Someone who asks for Annual leave on compassionate grounds, by arrangement beforehand, must be given what they’ve earned (general wage order, para. 11): approve it. The employer may also grant 5 unpaid days a year. Those aren’t a right, so they aren’t here: give Bereavement leave 5 days a year to offer it.",
    "Breaks to breastfeed, in an Act signed in November 2026, aren’t in this Policy.",
    "Someone who leaves within two months of a Leave year’s start is owed none of its Annual leave. Here they have a share.",
    "An employer may put all its Workers’ sickness on one yearly cycle (s.30(5)). Here it follows the Start date.",
    "The general wage order’s leave was read in an edition of 2012, as a newer one couldn’t be opened. The notice of May 2026 changes only its wages, but those between weren’t read.",
  ],
  forEachWorker: [
    "Has a child placed with them for adoption: the law gives a month from the placement (s.29A). Record it under a Type of its own.",
  ],
};
