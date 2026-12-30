import type { CountryTemplate } from "../template.ts";

const checked = "2026-12-30";

export const gibraltar: CountryTemplate = {
  country: "GI",
  version: 1,
  lawAsOf: "2027-01-01",
  grade: "fits",
  setup: {
    leaveYear: { day: 1, month: 1 },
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
              { months: 36, allowance: 20 },
              { months: 60, allowance: 22 },
              { months: 96, allowance: 25 },
            ],
          },
          proRate: true,
          scalesUp: true,
          accrual: "monthly",
          canBeTaken: "nextYear",
          waitingPeriod: "none",
          carryOver: {
            tiers: [{ cap: "unlimited", expiryMonths: 12 }],
            deficitCarries: false,
            protectedBy: [],
          },
        },
      },
      sickness: {
        approval: false,
        backdating: "unlimited",
        counting: {
          per: "rolling",
          unit: "days",
          allowance: 30,
          length: { count: 12, unit: "months" },
          runs: "backward",
          proRate: true,
        },
      },
      maternity: {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "arrival",
          unit: "weeks",
          allowance: 40,
          allowanceForSeveral: null,
          window: {
            opensWeeksBefore: 14,
            closes: { count: 29, unit: "weeks" },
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
      "Earned in one calendar year and taken in the next: 15 days, 20 after 3 years’ service, 22 after 5 and 25 after 8, for a five-day week (Annual and Public Holidays Order, para. 4 and Schedule 2). Holidays come on top. Part-timers have a share.",
    sickness:
      "Six weeks in any 12 months, two on full pay and four on half (Sick Pay Order, para. 3). A week is as many days as the Worker usually works.",
    maternity:
      "14 weeks for everyone, from up to 11 weeks before the week the baby is due (regs. 5 and 6). With a year’s service she may stay away until 29 weeks after the week of the birth begins (reg. 11), so at most 40 weeks in all. The Window opens 2 weeks sooner than the law’s, for a baby who comes late.",
  },
  sources: [
    {
      url: "https://gibraltarlaws.gov.gi/uploads/legislations/employment/1968.12.17/1968.12.17(27-04-22).pdf",
      what: "Employment (Annual and Public Holidays) Order, as amended to 2022, the current version: paras. 2 to 10 and Schedule 2",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.gibraltarlaws.gov.gi/legislations/employment-sick-pay-order-16/download",
      what: "Employment (Sick Pay) Order 1974, as amended to 2021: para. 3",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.gibraltarlaws.gov.gi/legislations/employment-maternity-and-parental-leave-and-health-and-safety-regulations-1996-29/download",
      what: "Employment (Maternity and Parental Leave, and Health and Safety) Regulations 1996, as amended to 2016: regs. 3 to 14 and 25 to 30",
      kind: "statute",
      checked,
    },
    {
      url: "https://gibraltarlaws.gov.gi/legislations/working-time-act-341/download",
      what: "Working Time Act 1999: s.11 on annual holidays, and s.12C on flight crew",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.gibraltarlaws.gov.gi/legislations/employment-act-9",
      what: "The Employment Act, with everything made under it to November 2026: none gives paternity or bereavement leave",
      kind: "official",
      checked,
    },
    {
      url: "https://www.gibraltar.gov.gi/uploads/documents/employment/Department%20of%20Employment%20Information%20Leaflet-2025.pdf",
      what: "Department of Employment leaflet, 2025: the same Annual leave and sick leave",
      kind: "official",
      checked,
    },
    {
      url: "https://www.chronicle.gi/?p=178071",
      what: "Gibraltar Chronicle, 14 July 2026: parental leave and bereavement leave for parents are promised",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    "The law gives no paternity, bereavement or marriage leave. The government promised parental leave, and leave for parents who lose a child, in July 2026. No Bill for either was found by December.",
    "A year’s Annual leave is for the calendar year before, so someone new has none to take until January.",
    "The Order sets a part year’s Annual leave by tables of weeks worked. Time shares it out evenly by the month, which can come to a day or two less.",
    "For a six-day week the law gives 18, 24, 26 and 30 days, and for seven days 21, 28, 31 and 35. Time scales the days to about that where the Full-time week is five days. If yours is six or seven, set those figures instead.",
    "Annual leave is taken in one stretch unless both agree to split it, and then one part must be at least seven days in a row, days off included. Time doesn’t check that.",
    "Sick leave needs 3 months’ service, notice within 3 days and a doctor’s certificate. Here everyone has it from the first day.",
    "With less than a year’s service, 11 weeks before the week the baby is due, maternity leave is 14 weeks. Here everyone has 40.",
    "Parental leave, 4 months unpaid for each child under 5 after a year’s service and at most 4 weeks a year, isn’t here. Nor are 5 unpaid days a year for a family emergency (regs. 25 to 29). Give each a Type of its own.",
    "Dock workers in the labour pool, and official employers in the Joint Industrial Council, aren’t under the Holidays Order. Flight crew have at least four weeks (Working Time Act, s.12C).",
  ],
  forEachWorker: [
    "Started or left partway through a year: check their Annual leave against the weeks they worked in the Order’s Schedule 2, and add what’s missing with an Adjustment.",
    "Reaches 3, 5 or 8 years’ service in the year they take the leave: the Order doesn’t say on which day service is measured. To give the higher amount at once, add 5, 2 or 3 days with an Adjustment, or their share of those for part-timers.",
    "Is new to Time: give them the leave they earned last year with an Adjustment.",
    "Has less than a year’s service, 11 weeks before the week her baby is due: record 14 weeks of Maternity leave, not the 40 Time shows, or until the birth if that’s later.",
    "Has a doctor’s certificate that she can’t return when the 29 weeks end: add up to 4 weeks to her Maternity leave with an Adjustment that also makes its Window close later (reg. 14).",
    "Has her baby after the expected date: add the days she’s short of, up to 29 weeks after the week of the birth begins, to her Maternity leave with an Adjustment.",
  ],
};
