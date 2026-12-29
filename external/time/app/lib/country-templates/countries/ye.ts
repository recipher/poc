import type { CountryTemplate } from "../template.ts";

/** The day each source here was opened. */
const checked = "2026-12-28";

/** Yemen’s statutory minimum, by Labour Law 5 of 1995 as changed in 2008. */
export const yemen: CountryTemplate = {
  country: "YE",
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
          waitingPeriod: "none",
          carryOver: {
            tiers: [
              {
                cap: 15,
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
          allowance: 70,
          allowanceForSeveral: 90,
          window: {
            opensWeeksBefore: 8,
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
          per: "occasion",
          unit: "calendarDays",
          proRate: false,
          gives: {
            cases: [
              {
                name: "Death of a husband",
                allowance: 40,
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
          unit: "calendarDays",
          proRate: false,
          gives: {
            allowance: 31,
            deadline: null,
            mostBlocks: 1,
          },
        },
      },
    },
  },
  about: {
    annual:
      "2.5 days a month. Weekly rest days count, as the law leaves out only Holidays. Half of a year’s leave may be put off to the next.",
    sickness:
      "Recorded and not counted: 8 months on falling pay, then unpaid until they recover or are found unfit.",
    maternity: "20 days more for twins.",
    bereavement:
      "Paid, from the death. The law gives nothing for another death.",
    marriage: "Paid, for a first marriage.",
  },
  sources: [
    {
      url: "https://mithaq-ye.netlify.app/guides/work/",
      what: "Labour Law 5 of 1995 in Arabic, with the changes of 2008 marked: arts. 45, and 79 to 87",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.mohamah.net/law/?p=55461",
      what: "The same, before the change of 2008",
      kind: "statute",
      checked,
    },
    {
      url: "https://hrlibrary.law.umn.edu/arabic/Yemeni_Laws/Yemeni_Laws87.pdf",
      what: "The same, another copy: art. 80",
      kind: "statute",
      checked,
    },
    {
      url: "https://wageindicator.org/ar-ye/work-in-yemen/labour-law/maternity-and-work",
      what: "WageIndicator, in Arabic: 70 days, and 20 more, since Law 15 of 2008",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    "The text with the changes of 2008 was read on a private site, not in the gazette.",
    "One guide says that annual leave comes only after a year. The law doesn’t, so here nobody has to wait.",
    "Areas under the de facto authorities may have other rules, which weren’t checked.",
    "Marriage leave is for a first marriage. Time gives it for each.",
  ],
  forEachWorker: [
    "Has a complicated birth: add 20 days to their Maternity leave with an Adjustment, for 90 in all.",
    "Is a widow who wants to finish her mourning: add up to 90 days, unpaid, to her Bereavement leave with an Adjustment.",
    "Goes on Hajj: the law gives 20 days after 4 years, once. Record it under a Type of its own.",
  ],
};
