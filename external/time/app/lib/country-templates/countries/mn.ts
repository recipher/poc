import type { CountryTemplate } from "../template.ts";

const checked = "2026-12-28";

/** Mongolia’s statutory minimum, by the Labour Law of 2021. */
export const mongolia: CountryTemplate = {
  country: "MN",
  version: 2,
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
          allowance: 15,
          steps: {
            countFrom: "reachedIn",
            list: [
              { months: 60, allowance: 18 },
              { months: 120, allowance: 20 },
              { months: 180, allowance: 22 },
              { months: 240, allowance: 24 },
              { months: 300, allowance: 26 },
              { months: 372, allowance: 29 },
            ],
          },
          proRate: false,
          wholeFirstYear: false,
          accrual: "upfront",
          waitingPeriod: {
            length: 6,
            unit: "months",
            variant: "creditedAtEnd",
          },
          carryOver: {
            tiers: [{ cap: null, expiryMonths: null }],
            deficitCarries: false,
            protectedBy: [],
          },
          schedulingRules: [
            {
              kind: "requirement",
              id: "ten-days",
              length: { amount: 10, unit: "days" },
            },
          ],
        },
      },
      sickness: {
        approval: false,
        backdating: "unlimited",
        counting: { per: "none", unit: "days" },
      },
      maternity: {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "arrival",
          unit: "calendarDays",
          allowance: 120,
          allowanceForSeveral: 140,
          window: {
            opensWeeksBefore: 18,
            closes: { count: 18, unit: "weeks" },
          },
          mostBlocks: null,
        },
      },
      paternity: {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "arrival",
          unit: "days",
          allowance: 10,
          allowanceForSeveral: null,
          window: { opensWeeksBefore: 1, closes: { count: 13, unit: "weeks" } },
          mostBlocks: null,
        },
      },
      bereavement: "none",
      marriage: "none",
    },
  },
  about: {
    annual:
      "15 days and more by years worked, for any employer. One part is at least 10 days in a row. Nothing read cuts this for part-timers, so nobody’s is pro-rated.",
    sickness:
      "Recorded and not counted: the law names no days, and social insurance pays by certificate.",
    maternity: "120 days, or 140 for twins (art.137).",
    paternity:
      "At least 10 days for a newborn (art.137.5). The law says only “days”: they’re Working days here, which never give less. No dates for it were found in the law, so its Window here is a wide one.",
  },
  sources: [
    {
      url: "https://legalinfo.mn/en/edtl/16532053891911",
      what: "Labour Law 2021, official English: arts.96 to 100 and 137 to 139",
      kind: "statute",
      checked: "2026-12-31",
    },
    {
      url: "https://www.mondaq.com/employee-benefits-compensation/1172352/procedure-for-determining-the-average-salary-and-for-granting-annual-leave-and-calculating-annual-leave-pay",
      what: "GRATA: annual leave by the ministry’s procedure, counted from the first employment",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    "The law has no Carry-over: leave is taken each year, and paid at one and a half times where work prevented it.",
    "Hard conditions bring more: 5, 7, 9, 12, 15 or 18 days on top by service, in place of 3, 5, 7, 9, 11 or 14.",
    "Childcare leave to a child’s third birthday isn’t here: give it a Type of its own.",
  ],
  forEachWorker: [
    "Worked for other employers before: set their Service date to their first job, so their extra days come sooner.",
    "Is under 18 or has a disability: add 5 days of Annual leave with a Yearly addition. For someone under 18, its last Leave year is the one in which they turn 18.",
    "Works in hard conditions: from the Leave year they reach 5 years’ service, add 2 extra days of Annual leave with a Yearly addition. Make another of one day from 20 years, and another from 25.",
  ],
};
