import type { CountryTemplate } from "../template.ts";

/** The day each source here was opened. */
const checked = "2026-12-28";

/** Israel’s statutory minimum. The Annual Leave Law’s year of work starts on 1 January. */
export const israel: CountryTemplate = {
  country: "IL",
  version: 1,
  lawAsOf: "2027-01-01",
  grade: "fits",
  setup: {
    leaveYear: {
      day: 1,
      month: 1,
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
          allowance: 16,
          steps: {
            countFrom: "reachedIn",
            list: [
              {
                months: 60,
                allowance: 18,
              },
              {
                months: 72,
                allowance: 21,
              },
              {
                months: 84,
                allowance: 22,
              },
              {
                months: 96,
                allowance: 23,
              },
              {
                months: 108,
                allowance: 24,
              },
              {
                months: 120,
                allowance: 25,
              },
              {
                months: 132,
                allowance: 26,
              },
              {
                months: 144,
                allowance: 27,
              },
              {
                months: 156,
                allowance: 28,
              },
            ],
          },
          accrual: "monthly",
          waitingPeriod: "none",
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
          schedulingRules: [
            {
              kind: "requirement",
              id: "one-part",
              length: {
                amount: 1,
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
          per: "leaveYear",
          unit: "calendarDays",
          dayCount: {
            days: "exceptHolidaysAndRestDay",
            restDay: 6,
          },
          allowance: 18,
          accrual: "monthly",
          waitingPeriod: "none",
          carryOver: {
            tiers: [
              {
                cap: 90,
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
          allowance: 26,
          allowanceForSeveral: 29,
          window: {
            opensWeeksBefore: 7,
            closes: {
              count: 29,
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
          allowance: 5,
          allowanceForSeveral: null,
          window: {
            opensWeeksBefore: 0,
            closes: {
              count: 2,
              unit: "weeks",
            },
          },
          mostBlocks: 1,
        },
      },
      bereavement: {
        approval: false,
        backdating: "unlimited",
        counting: {
          per: "none",
          unit: "days",
        },
      },
      marriage: "none",
    },
  },
  about: {
    annual:
      "The law’s own days, of which a week off uses 7, its rest day among them. Holidays don’t use any.",
    sickness:
      "1.5 days for each month, building up to 90. Saturdays and Holidays aren’t counted, as for someone paid by the day.",
    maternity:
      "Up to 7 weeks before the due date. The first 15 weeks are paid. The law gives 15 in all to someone with under 12 months’ service, and here everyone has 26.",
    paternity:
      "From the day after the birth. By the law 3 of them come out of Annual leave and 2 out of Sickness.",
    bereavement:
      "Recorded and not counted: the law keeps days of mourning out of annual leave and names no number. 7 days is the custom, and in the extension orders seen for some trades.",
  },
  sources: [
    {
      url: "https://www.btl.gov.il/Laws1/00_0082_000000.pdf",
      what: "Annual Leave Law 1951, in Hebrew: ss. 1 to 7",
      kind: "statute",
      checked,
    },
    {
      url: "https://he.wikisource.org/wiki/חוק_עבודת_נשים",
      what: "Employment of Women Law 1954, consolidated to 2026, in Hebrew: ss. 6 and 7",
      kind: "statute",
      checked,
    },
    {
      url: "https://he.wikisource.org/wiki/חוק_דמי_מחלה",
      what: "Sick Pay Law 1976, consolidated, in Hebrew: ss. 2 and 4",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.cwsisrael.com/annual-leave-in-israel-statutory-rights/",
      what: "Carrying leave over for two years",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    "Annual leave goes by the days worked in the calendar year: whole from 200, or from 240 in a year they start or leave in. Time goes by the months.",
    "Sick days stop building up at 90. Here up to 90 carry over, and the new year’s are added to them.",
    "Sick days are counted two ways, by how someone is paid. Here everyone has the more generous.",
    "A parent may stay away unpaid after maternity leave for a quarter of the months they had worked, up to a year from the birth.",
    "Marriage leave comes only from extension orders, which differ by trade. They weren’t checked, so it isn’t here.",
    "Leave for a relative’s memorial day, from July 2026, was seen only in the news, so it isn’t here.",
  ],
  forEachWorker: [
    "Starts or leaves during a year: divide the days they worked by 240, take that share of their year’s Annual leave, and make up what’s missing with an Adjustment.",
    "Has three or more babies at once: add 3 weeks to their Maternity leave for each after the second, with an Adjustment.",
    "Has a baby who stays in hospital over 2 weeks: add the stay, in whole weeks up to 20, to their Maternity leave with an Adjustment that also makes its Window close later. If it’s the mother who stays, add up to 4.",
    "Has a baby with a complex disability: add 5 weeks to their Maternity leave with an Adjustment that also makes its Window close later.",
    "Takes over part of the mother’s leave: add those weeks’ Working days to their Paternity leave with an Adjustment that also makes its Window close later.",
    "Works in a trade with an extension order or collective agreement: check it for mourning and marriage leave.",
  ],
};
