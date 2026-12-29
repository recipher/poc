import type { CountryTemplate } from "../template.ts";

/** The day each source here was opened. */
const checked = "2026-12-28";

/** Oman’s statutory minimum, by the Labour Law of 2023. */
export const oman: CountryTemplate = {
  country: "OM",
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
                cap: 30,
                expiryMonths: 12,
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
          allowance: 182,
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
          allowance: 98,
          allowanceForSeveral: null,
          window: {
            opensWeeksBefore: 2,
            closes: {
              count: 14,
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
          allowance: 7,
          allowanceForSeveral: null,
          window: {
            opensWeeksBefore: 0,
            closes: {
              count: 14,
              unit: "weeks",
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
                name: "Death of a wife or child",
                allowance: 14,
                deadline: null,
                mostBlocks: 1,
              },
              {
                name: "Death of a parent, grandparent, brother or sister",
                allowance: 5,
                deadline: null,
                mostBlocks: 1,
              },
              {
                name: "Death of an uncle or aunt",
                allowance: 4,
                deadline: null,
                mostBlocks: 1,
              },
              {
                name: "Death of a husband, for a Muslim widow",
                allowance: 130,
                deadline: null,
                mostBlocks: 1,
              },
              {
                name: "Death of a husband, for another widow",
                allowance: 14,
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
      "All 30 once 6 months have been worked. The law doesn’t say which days count: weekly rest days do here, and Holidays don’t.",
    sickness:
      "On pay that falls from 100% to 35%. Recorded in Working days, not pro-rated, as the law names no Unit.",
    maternity: "Up to 14 days before the birth.",
    paternity: "For a child born alive, before they’re 98 days old.",
    bereavement:
      "The law gives 10, 3 and 2 days. They’re 14, 5 and 4 calendar days here, except Holidays, as it names no Unit: enough for as many Working days. Widows’ days run from the death.",
  },
  sources: [
    {
      url: "https://decree.om/2023/rd20230053/",
      what: "Labour Law, Royal Decree 53 of 2023, in English: arts. 77 to 84",
      kind: "statute",
      checked,
    },
    {
      url: "https://decree.om/2023/rd20230052/",
      what: "Social Protection Law, Royal Decree 52 of 2023: arts. 129 to 133",
      kind: "statute",
      checked,
    },
    {
      url: "https://blog.decree.om/2026/leave-under-omans-labour-law-a-complete-breakdown/",
      what: "Every kind of leave as it stood in 2026",
      kind: "secondary",
      checked,
    },
    {
      url: "https://wageindicator.org/ar-om/work-in-oman/labour-law/annual-leave-and-holidays",
      what: "WageIndicator, in Arabic: holidays during leave",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    "A guide says that a public holiday inside annual leave gives no extra day, and others that it isn’t counted. The law is silent, so here it isn’t counted, which gives more.",
    "Changes to the Labour Law up to Royal Decree 66 of 2026 weren’t read. An account of leave in 2026 gives the same amounts.",
    "Everyone must take at least 30 days every two years. Time doesn’t warn of it.",
    "A mother may take 98 days more of childcare leave within a year. Give it a Type of its own.",
    "Rules of the free zones weren’t checked.",
    "The law gives the year’s Sickness whole. Time cuts it to a share for someone who leaves part-way through a Leave year.",
  ],
  forEachWorker: [
    "Couldn’t take their leave because of work: the limit of 30 days carried over doesn’t hold. Add what lapsed with an Adjustment.",
    "Is Omani: they also have 15 days a year for exams, and 15 to accompany a sick relative. Record each under a Type of its own.",
    "Goes on Hajj: the law gives 15 days after a year, once. Record it under a Type of its own.",
    "Leaves part-way through a Leave year: give them the whole of that year’s Sickness, not a share, with an Adjustment.",
  ],
};
