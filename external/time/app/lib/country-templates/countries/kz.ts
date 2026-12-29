import type { CountryTemplate } from "../template.ts";

/** The day each source here was opened. */
const checked = "2026-12-28";

/** Kazakhstan’s statutory minimum. */
export const kazakhstan: CountryTemplate = {
  country: "KZ",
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
          allowance: 24,
          wholeFirstYear: false,
          accrual: "upfront",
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
            opensWeeksBefore: 13,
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
      "At any time in the working year, by agreement. Unused leave doesn’t lapse: the law has it all paid at the end.",
    sickness:
      "Recorded and not counted: no limit on the leave was found in the law.",
    maternity: "70 days before the birth and 56 after, 70 after for twins.",
    paternity: "Unpaid, for the birth of a child. The mother may take it too.",
    bereavement: "Unpaid, for a close relative or a partner’s.",
    marriage: "Unpaid.",
  },
  sources: [
    {
      url: "https://prg.kz/m/amp/document/38910832/8/880000",
      what: "Labour Code in Russian, current in December 2026: arts. 87 to 96",
      kind: "statute",
      checked,
    },
    {
      url: "https://prg.kz/m/amp/document/38910832/9/970000",
      what: "Labour Code: arts. 97 to 99",
      kind: "statute",
      checked,
    },
  ],
  cannotHold: [
    "Unpaid leave to care for a child until they’re 3 isn’t in this Policy. Give it a Type of its own.",
    "Up to 3 working days a year for medical screening aren’t in this Policy.",
  ],
  forEachWorker: [
    "Has a complicated birth: add 14 days to their Maternity leave with an Adjustment, for 140 in all.",
    "Has their baby after the due date: add the days it was late to their Maternity leave with an Adjustment.",
    "Lives in an area affected by nuclear tests: add 44 days to their Maternity leave with an Adjustment, for 170 in all. After a complicated birth or for twins, bring it to 184.",
    "Does heavy, harmful or hazardous work, or has a disability of group 1 or 2: add at least 6 days of Annual leave each Leave year with an Adjustment.",
  ],
};
