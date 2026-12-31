import type { CountryTemplate } from "../template.ts";

const checked = "2026-12-28";

/** Kyrgyzstan’s statutory minimum, by the Labour Code of 2025. */
export const kyrgyzstan: CountryTemplate = {
  country: "KG",
  version: 2,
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
          allowance: 28,
          wholeFirstYear: false,
          accrual: "upfront",
          waitingPeriod: {
            length: 11,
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
              count: 26,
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
          allowance: 5,
          allowanceForSeveral: null,
          window: {
            opensWeeksBefore: 0,
            closes: {
              count: 3,
              unit: "months",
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
          proRate: false,
          gives: {
            allowance: 5,
            deadline: null,
            mostBlocks: 1,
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
            allowance: 5,
            deadline: null,
            mostBlocks: 1,
          },
        },
      },
    },
  },
  about: {
    annual:
      "After 11 months in the first year. Leave not given is never lost, by art. 74.",
    sickness:
      "Recorded and not counted: no limit on the leave was found in the law.",
    maternity: "70 days before the birth and 56 after, 70 after for twins.",
    paternity: "Unpaid, for the birth of a child. The mother may take it too.",
    bereavement: "Unpaid, for a close relative.",
    marriage: "Unpaid.",
  },
  sources: [
    {
      url: "https://faolex.fao.org/docs/pdf/kyr241866.pdf",
      what: "Labour Code of 23 January 2025, in Russian: arts. 68 to 77 and 148",
      kind: "statute",
      checked: "2026-12-31",
    },
    {
      url: "https://24.kg/obschestvo/335498_ejegodnyiy_otpusk_vkyirgyizstane_kak_ikogda_rabotodatel_obyazan_ego_predostavit/",
      what: "Annual leave in practice",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    "Changes since January 2025 weren’t found, and weren’t ruled out.",
    "Leave may not be put off two years running. Time doesn’t warn of it.",
    "Leave to care for a child until they’re 3 isn’t in this Policy. Give it a Type of its own.",
  ],
  forEachWorker: [
    "Is under 18, or disabled: add 2 days of Annual leave with a Yearly addition. For someone under 18, its last Leave year is the one in which they turn 18.",
    "Has a complicated birth: add 14 days to their Maternity leave with an Adjustment, for 140 in all.",
    "Has their baby after the due date: add the days it was late to their Maternity leave with an Adjustment.",
    "Works in the high mountains or a remote area: add 14 days to their Maternity leave with an Adjustment. After a complicated birth bring it to 156, and for twins to 180.",
    "Works in harmful, dangerous or special conditions, irregular hours, or the high mountains: look up the additional leave for their job and add it to Annual leave with a Yearly addition.",
  ],
};
