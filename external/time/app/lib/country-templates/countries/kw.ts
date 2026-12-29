import type { CountryTemplate } from "../template.ts";

/** The day each source here was opened. */
const checked = "2026-12-28";

/** Kuwait’s statutory minimum, by Law 6 of 2010 as Law 85 of 2017 changed it. */
export const kuwait: CountryTemplate = {
  country: "KW",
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
          allowance: 30,
          proRate: false,
          wholeFirstYear: false,
          accrual: "upfront",
          waitingPeriod: {
            length: 6,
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
          unit: "days",
          allowance: 75,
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
          allowance: 70,
          allowanceForSeveral: null,
          window: {
            opensWeeksBefore: 6,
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
                name: "Death of a husband, for a Muslim widow",
                allowance: 133,
                deadline: null,
                mostBlocks: 1,
              },
              {
                name: "Death of a husband, for another widow",
                allowance: 21,
                deadline: null,
                mostBlocks: 1,
              },
            ],
          },
        },
      },
      marriage: "none",
    },
  },
  about: {
    annual:
      "All 30 once 6 months have been worked. The law gives 30 working days whatever the week, so they aren’t pro-rated for someone who works fewer days.",
    sickness:
      "45 days on falling pay and 30 unpaid. Recorded in Working days, not pro-rated, as the law names no Unit.",
    maternity: "Paid. An employer may give up to 4 months more unpaid.",
    bereavement:
      "3 days for a relative to the second degree. They’re 5 calendar days here, except Holidays, as the law names no Unit: enough for 3 Working days. A Muslim widow has 4 months and 10 days.",
  },
  sources: [
    {
      url: "https://www.alkarama.org/sites/default/files/2017-06/Law%20Of%20Labor_AR.pdf",
      what: "Labour Law 6 of 2010 in Arabic, before the change of 2017: arts. 69 to 74",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.mohamah.net/law/?p=150794",
      what: "In Arabic: art. 70 quoted as it is now, with 6 months, 30 working days and what isn’t counted",
      kind: "secondary",
      checked,
    },
    {
      url: "https://gulfmigration.grc.net/kuwait-amending-some-provisons-of-law-no-6-of-2010-concerning-labour/?print=pdf",
      what: "What Law 85 of 2017 changed",
      kind: "secondary",
      checked,
    },
    {
      url: "https://www.migrant-rights.org/wp-content/uploads/2023/09/Know-Your-Rights_Kuwait_Labour-Law-as-of-Oct-9.pdf",
      what: "Annual, sick, maternity, mourning and Hajj leave",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    "The gazette’s text of Law 85 of 2017 wasn’t opened. Some guides still give 9 months before the first leave.",
    "Illnesses hard to cure are outside the 75 days, by the minister’s decision.",
    "The 4 unpaid months after maternity leave need the employer’s agreement, so they aren’t here.",
    "The law gives the year’s Sickness whole. Time cuts it to a share for someone who leaves part-way through a Leave year.",
  ],
  forEachWorker: [
    "Has an illness on the minister’s list: add the days it takes to their Sickness with an Adjustment.",
    "Is given the unpaid months after maternity leave: add their days to their Maternity leave with an Adjustment that also makes its Window close later.",
    "Goes on Hajj: the law gives 21 days after 2 years, once. Record it under a Type of its own.",
    "Leaves part-way through a Leave year: give them the whole of that year’s Sickness, not a share, with an Adjustment.",
  ],
};
