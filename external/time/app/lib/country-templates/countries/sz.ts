import type { CountryTemplate } from "../template.ts";

const checked = "2026-12-30";

export const eswatini: CountryTemplate = {
  country: "SZ",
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
          accrual: "monthly",
          canBeTaken: "nextYear",
          waitingPeriod: "none",
          carryOver: {
            tiers: [
              {
                cap: "unlimited",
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
          per: "leaveYear",
          unit: "days",
          allowance: 28,
          proRate: false,
          wholeFirstYear: true,
          wholeLastYearFrom: "first",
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
          unit: "calendarDays",
          allowance: 84,
          allowanceForSeveral: null,
          window: {
            opensWeeksBefore: 9,
            closes: {
              count: 13,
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
          per: "leaveYear",
          unit: "calendarDays",
          allowance: 31,
          wholeFirstYear: true,
          wholeLastYearFrom: "first",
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
      marriage: "none",
    },
  },
  about: {
    annual:
      "Two weeks after each 12 months of work, taken in the next year (ss.121 and 122). A week is any 7 days in a row, so rest days inside it count. A paid public holiday inside it adds a day (s.126).",
    sickness:
      "14 days on full pay and 14 on half pay in each year of employment, after three months, with a doctor’s certificate (ss.129 and 130). The law says only “days”: they’re Working days here, which never give less.",
    maternity:
      "12 weeks, after 12 months’ service: up to 6 before the birth, as she chooses, and at least 6 after it (ss.102 and 103). Only two weeks of it must be paid.",
    bereavement:
      "Compassionate leave: a month in all each year, when someone in the immediate family dies (s.122(5) and (6)): a spouse, common-law or not, a parent, step-parent, grandparent, child, stepchild, grandchild, brother, sister, half-brother or half-sister (s.2). It may be unpaid. 31 days is the longest a month can be.",
  },
  sources: [
    {
      url: "https://www.osall.org.za/docs/2011/03/Swaziland-Employment-Act-of-1980.pdf",
      what: "Employment Act 5 of 1980 with its changes up to Act 5 of 1997, an unofficial copy on a law librarians’ site: ss.2, 102 to 108 and 119 to 130",
      kind: "statute",
      checked: checked,
    },
    {
      url: "https://business-eswatini.co.sz/wp-content/uploads/2024/10/Legal-Notice-Building-Construction-2024-DRAFT-EDITED.doc",
      what: "The draft wage order of 2024 for building and construction, on an employers’ federation’s site: its leave",
      kind: "secondary",
      checked: checked,
    },
    {
      url: "https://transcripts.un.org/en/cescr/22",
      what: "The government to a UN committee, 2 November 2026, an automatic transcript: Bill 12 of 2024 is still going through Parliament",
      kind: "secondary",
      checked: checked,
    },
    {
      url: "https://swazi24.com/45101/news/govt-touts-labour-milestones-on-workers-day/",
      what: "Swazi24, 1 May 2026: the Employment Bill of 2024 is still before Parliament",
      kind: "secondary",
      checked: checked,
    },
    {
      url: "https://eswatinifinancialtimes.africa/?p=4497",
      what: "Eswatini Financial Times, October 2025: the Bill has stalled in the Senate",
      kind: "secondary",
      checked: checked,
    },
    {
      url: "https://www.rivermate.com/guides/eswatini/leave",
      what: "Rivermate, late 2026: the Bill isn’t law yet",
      kind: "secondary",
      checked: checked,
    },
    {
      url: "https://africarrieres.com/eswatini/en/guide/actualites/reforms",
      what: "Africarrieres: speaks of longer paternity leave, naming no law. Not relied on",
      kind: "secondary",
      checked: checked,
    },
  ],
  cannotHold: [
    "Wage orders for single industries set their own leave, often more Annual leave. The published orders couldn’t be opened: check the one for each Account’s industry, and give it a Policy of its own.",
    "Annual leave must be given within 6 months of the year’s end, though one week a year may be put off for up to 4 years if agreed in writing (s.122). Time doesn’t check that, and never lets it lapse.",
    "Someone absent for more than 36 Working days in a year, without sickness, maternity or the employer’s approval, loses that year’s Annual leave (s.121(2)). Here they keep it.",
    "Someone who leaves within their first three months is owed no Annual leave (s.123). Here they have a share.",
    "Maternity leave needs 12 months’ service, and the law may owe it only once in 24 months (s.102). Time gives it for each Arrival.",
    "The law names no leave for a father or for a marriage.",
    "An Employment Bill to replace this Act was still before Parliament in November 2026, as the government told a UN committee. No report that it had passed was found by the end of December, but the Gazette couldn’t be checked.",
    "An hour a day to nurse a baby, for three months after maternity leave, isn’t in this Policy (s.103(5)).",
  ],
  forEachWorker: [
    "Leaves after more than three months: they’re owed a day’s wages for each full month of the current year (s.123). Time’s share of the 14 calendar days can come to a little less. Add what’s missing with an Adjustment.",
    "Has her baby after the expected date: add the days the baby was late to her Maternity leave with an Adjustment (s.103(4)).",
    "Falls ill from the birth: she’s due up to 6 weeks more, as a doctor recommends (s.104). Add up to 42 days to her Maternity leave with an Adjustment that also makes its Window longer.",
    "Takes Annual leave before the year is done, because the employer closes for a time and they agree (s.122(3)): approve it, though their Balance shows it as not yet usable.",
  ],
};
