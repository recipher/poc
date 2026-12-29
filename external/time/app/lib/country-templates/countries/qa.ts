import type { CountryTemplate } from "../template.ts";

/** The day each source here was opened. */
const checked = "2026-12-28";

/** Qatar’s statutory minimum, by Labour Law 14 of 2004. */
export const qatar: CountryTemplate = {
  country: "QA",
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
                allowance: 28,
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
        },
      },
      sickness: {
        approval: false,
        backdating: "unlimited",
        counting: {
          per: "leaveYear",
          unit: "calendarDays",
          allowance: 84,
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
          unit: "calendarDays",
          allowance: 50,
          allowanceForSeveral: null,
          window: {
            opensWeeksBefore: 3,
            closes: {
              count: 8,
              unit: "weeks",
            },
          },
          mostBlocks: 1,
        },
      },
      paternity: "none",
      bereavement: "none",
      marriage: "none",
    },
  },
  about: {
    annual:
      "3 weeks after a year, and 4 weeks from 5 years’ service. The law doesn’t mention Holidays inside it, so here they don’t use any.",
    sickness:
      "2 weeks on full pay, 4 on half and then unpaid, after 3 months. 12 weeks is when an employer may dismiss.",
    maternity:
      "At least 35 days after the birth. The law asks for a year’s service first, and here nobody has to wait.",
  },
  sources: [
    {
      url: "https://www4.aucegypt.edu/CMRS/Files/Law_14_2004_3961%20(1).pdf",
      what: "Labour Law 14 of 2004, in English: arts. 78 to 85 and 96",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.clydeco.com/en/insights/2026/07/qatar-updates-the-labour-law-what-employers-need",
      what: "The changes of 2026, none of them to leave",
      kind: "secondary",
      checked,
    },
    {
      url: "https://wageindicator.org/ar-qa/work-in-qatar/labour-law/annual-leave-and-holidays",
      what: "WageIndicator, in Arabic: 3 weeks as 18 working days",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    "The copy of the law read is older than its later changes. An account of those of 2026 names none to leave.",
    "Sick leave goes on past 12 weeks, unpaid, until the Worker returns, resigns or is dismissed. Time shows the days over and refuses none.",
    "Only half of a year’s leave may be put off. Here all of it carries over, so the first year’s, which comes after that year, isn’t lost.",
    "Leave may be split in two at most. Time doesn’t warn of a third part.",
    "The Qatar Financial Centre has employment rules of its own, which weren’t checked.",
    "The law gives the year’s Sickness whole. Time cuts it to a share for someone who leaves part-way through a Leave year.",
  ],
  forEachWorker: [
    "Is unfit to return after maternity leave: add up to 60 days, unpaid, to it with an Adjustment that also makes its Window close later.",
    "Goes on Hajj: the law gives 20 days, unpaid, once. Record it under a Type of its own.",
    "Leaves part-way through a Leave year: give them the whole of that year’s Sickness, not a share, with an Adjustment.",
  ],
};
