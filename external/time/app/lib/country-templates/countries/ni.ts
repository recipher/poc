import type { CountryTemplate } from "../template.ts";

const checked = "2026-12-30";

export const nicaragua: CountryTemplate = {
  country: "NI",
  version: 1,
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
          unit: "calendarDays",
          dayCount: { days: "exceptHolidays" },
          allowance: 30,
          accrual: "monthly",
          waitingPeriod: {
            length: 6,
            unit: "months",
            variant: "creditedAtEnd",
          },
          carryOver: {
            tiers: [{ cap: "unlimited", expiryMonths: null }],
            deficitCarries: false,
            protectedBy: [],
          },
          schedulingRules: [
            {
              kind: "requirement",
              id: "fifteen-days",
              length: { amount: 15, unit: "days" },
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
          allowance: 91,
          allowanceForSeveral: 105,
          window: { opensWeeksBefore: 6, closes: { count: 18, unit: "weeks" } },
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
          window: { opensWeeksBefore: 0, closes: { count: 1, unit: "months" } },
          mostBlocks: 1,
        },
      },
      bereavement: {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "occasion",
          unit: "days",
          proRate: false,
          gives: { allowance: 3, deadline: null, mostBlocks: 1 },
        },
      },
      marriage: {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "occasion",
          unit: "days",
          proRate: false,
          gives: { allowance: 5, deadline: null, mostBlocks: 1 },
        },
      },
    },
  },
  about: {
    annual:
      "15 days in a row for every 6 months worked, so 30 a year (art. 76). They’re calendar days. The Code doesn’t say if Holidays inside them count: here they don’t, which gives more.",
    sickness:
      "Recorded and not counted: 26 weeks, and 26 more, is how long one illness suspends the contract (art. 37), not a yearly limit.",
    maternity:
      "4 weeks before the birth and 9 after, by Ley 1247 of 2025. Ley 718 of 2010 adds 2 weeks after the birth for each baby after the first (art. 4), so twins have 15 weeks here. The Código del Trabajo still says 8 after, and 10 for a multiple birth (art. 141). All of it must be taken. The Window opens 2 weeks sooner, for a baby who comes late.",
    paternity:
      "5 calendar days, paid, for a husband or a partner in a stable union, when the baby is born (Constitution, art. 73 in Ley 1234, and Código de Familia, art. 79). The law gives no last day, so the Window is a month.",
    bereavement:
      "Up to 3 Working days in a row, for a parent, child, spouse or partner in a stable union (art. 73).",
    marriage: "Up to 5 Working days in a row (art. 73).",
  },
  sources: [
    {
      url: "https://sajurin.enriquebolanos.org/docs/96LEY%20185.pdf",
      what: "Ley 185, Código del Trabajo, as published in 1996, in a library’s copy: arts. 37, 42, 66, 73 to 79 and 141 to 144",
      kind: "statute",
      checked,
    },
    {
      url: "https://leybook.com/doc/34111/pdf",
      what: "Ley 1247, in force from 25 April 2025, in a legal database: 4 weeks before the birth and 9 after",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.leybook.com/doc/11211/pdf",
      what: "Ley 718 of 2010 on multiple births, in a legal database: art. 4, 2 weeks more after the birth for each baby after the first",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.leybook.com/doc/25992/pdf",
      what: "Its regulation, Decreto 53-2010, in the consolidation of 2020, in a legal database: art. 14, the same 2 weeks",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.leybook.com/doc/33889/pdf",
      what: "Ley 1234, the constitutional reform of 2025, in a legal database: art. 73, at least 90 days for a mother and 5 for a father",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.ecoi.net/en/file/local/2041870/5fd00a954.pdf",
      what: "Ley 870, Código de Familia, of 2014: art. 79, 5 calendar days for a father, and art. 261, leave for an adoption",
      kind: "statute",
      checked,
    },
    {
      url: "https://garciabodan.com/en/nicaragua-introduces-new-mandatory-public-holidays/",
      what: "Ley 1272: 4 more public holidays from January 2026",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    "Ley 718 is for families of limited means (art. 1), but its 2 weeks more for each extra baby name no such limit, and its regulation has the labour ministry guarantee them. Here every mother of twins has them.",
    "An adoption gives a mother 12 weeks and a father 5 days, and a man who adopts alone the mother’s 12 weeks (Código de Familia, art. 261). It isn’t here: give it a Type of its own.",
    "Leave falls due after each 6 months. Here a Worker can take it as it’s earned once their first 6 months are over.",
    "The employer draws up a leave calendar, and may agree other dates with the Worker (art. 76). Time doesn’t hold it, and never lets leave lapse.",
    "The Código del Trabajo was read as published in 1996, not in its consolidated edition. No later change to these leave articles was found, but one can’t be ruled out.",
    "Time for medical visits, and up to 6 Working days for the grave illness of someone at home, aren’t in this Policy: give them Types of their own (art. 74).",
  ],
  forEachWorker: [
    "Has three or more babies at once: add 14 days to her Maternity leave for each child after the second with an Adjustment.",
    "Leaves in their first 6 months: the law pays the Annual leave they’ve earned (arts. 42 and 77), but Time shows none before then. Add 2½ days for each month worked with an Adjustment, rounded up to a whole day.",
    "Has her baby after the expected date: the 9 weeks after the birth stay whole. Add the days it was late to her Maternity leave with an Adjustment.",
    "Loses a pregnancy, or has a birth that isn’t viable or goes wrong: the leave is as long as the medical certificate says (art. 141). Set it with an Adjustment to her Maternity leave.",
  ],
};
