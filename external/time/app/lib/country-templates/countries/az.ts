import type { CountryTemplate } from "../template.ts";

const checked = "2026-12-28";

/** Azerbaijan’s statutory minimum, at the managers’ and specialists’ amount. */
export const azerbaijan: CountryTemplate = {
  country: "AZ",
  version: 2,
  lawAsOf: "2027-01-01",
  grade: "workaround",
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
          steps: {
            countFrom: "reachedIn",
            list: [
              {
                months: 60,
                allowance: 32,
              },
              {
                months: 120,
                allowance: 34,
              },
              {
                months: 180,
                allowance: 36,
              },
            ],
          },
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
                expiryMonths: null,
              },
            ],
            deficitCarries: false,
            protectedBy: [],
          },
          schedulingRules: [
            {
              kind: "requirement",
              id: "one-part",
              length: {
                amount: 2,
                unit: "weeks",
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
          allowance: 126,
          allowanceForSeveral: 140,
          window: {
            opensWeeksBefore: 10,
            closes: {
              count: 20,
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
          unit: "calendarDays",
          allowance: 14,
          allowanceForSeveral: null,
          window: {
            opensWeeksBefore: 2,
            closes: {
              count: 8,
              unit: "weeks",
            },
          },
          mostBlocks: 1,
        },
      },
      bereavement: "none",
      marriage: "none",
    },
  },
  about: {
    annual:
      "Managers and specialists get 30 days and everyone else 21, each with 2, 4 and 6 more after 5, 10 and 15 years. Here everyone has the higher amount.",
    sickness:
      "Recorded and not counted: no limit on the leave was found in the law.",
    maternity: "70 days before the birth and 56 after, 70 after for twins.",
    paternity:
      "Paid, just before and after the birth, on a medical certificate.",
  },
  sources: [
    {
      url: "https://www.family.gov.az/store/media/%C6%8Fm%C9%99k%20M%C9%99c.doc",
      what: "Labour Code in Azerbaijani, with changes to 2018: arts. 114 to 117, 125, 130 and 131",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.family.gov.az/store/media/NewFolder/Labor%20Code%20of%20the%20Republic%20of%20%20Azerbaijan.doc",
      what: "Labour Code in English, an older text: arts. 114 to 117, 125, and 130 to 137",
      kind: "statute",
      checked: "2026-12-31",
    },
    {
      url: "https://chambers.com/practice-guides/guides/employment-2026/azerbaijan/trends-and-developments",
      what: "The changes of January 2026",
      kind: "secondary",
      checked,
    },
    {
      url: "https://caliber.az/en/post/president-aliyev-approves-14-day-paid-leave-for-new-fathers",
      what: "The fathers’ 14 days, signed on 15 January 2026",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    "Time can’t give an amount by job within one Policy, so everyone has the managers’ and specialists’ 30 days.",
    "The Labour Code’s text of 2026 couldn’t be opened. The older text was read, with accounts of what changed since.",
    "Up to 7 days unpaid for family reasons, a death or a wedding among them, need the employer’s consent, so neither is a right here.",
  ],
  forEachWorker: [
    "Is a woman with two children under 14, or a father raising them alone: add 2 days of Annual leave with a Yearly addition, or 5 with three or more, or a disabled child. The amount isn’t for each child, so make one for each period it stays the same. For the number of children, one counts up to the Leave year in which they turn 14.",
    "Has a complicated birth: add 14 days to their Maternity leave with an Adjustment, for 140 in all.",
    "Has their baby after the due date: add the days it was late to their Maternity leave with an Adjustment.",
    "Works in farming: add 14 days to their Maternity leave with an Adjustment, 30 for a complicated birth and 40 for twins.",
    "Works underground, in hazardous conditions or under strain: look up the additional leave for their job. They get the longer of it and the days for service.",
  ],
};
