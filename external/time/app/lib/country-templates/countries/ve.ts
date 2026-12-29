import type { CountryTemplate } from "../template.ts";

/** The day each source here was opened. */
const checked = "2026-12-28";

/** One more day for each year after the first, to 30 (art. 190). */
const extraDays = Array.from({ length: 15 }, (_, index) => ({
  months: (2 + index) * 12,
  allowance: 16 + index,
}));

/** Venezuela’s statutory minimum, by the LOTTT. */
export const venezuela: CountryTemplate = {
  country: "VE",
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
          unit: "days",
          allowance: 15,
          steps: { countFrom: "reachedIn", list: extraDays },
          proRate: false,
          wholeFirstYear: false,
          accrual: "upfront",
          waitingPeriod: {
            length: 12,
            unit: "months",
            variant: "nothingUntilEnd",
          },
          carryOver: {
            tiers: [{ cap: "unlimited", expiryMonths: null }],
            deficitCarries: false,
            protectedBy: [],
          },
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
          unit: "weeks",
          allowance: 26,
          allowanceForSeveral: null,
          window: { opensWeeksBefore: 6, closes: { count: 26, unit: "weeks" } },
          mostBlocks: null,
        },
      },
      paternity: {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "arrival",
          unit: "calendarDays",
          allowance: 14,
          allowanceForSeveral: 21,
          window: { opensWeeksBefore: 0, closes: { count: 2, unit: "months" } },
          mostBlocks: 1,
        },
      },
      bereavement: "none",
      marriage: "none",
    },
  },
  about: {
    annual:
      "15 working days after the first year and one more each year, to 30.",
    sickness:
      "Recorded and not counted: the job is held for up to 12 months of each illness.",
    maternity:
      "6 weeks before the birth and 20 after. What isn’t used before is added after.",
    paternity: "14 days in a row from the birth, 21 for twins.",
  },
  sources: [
    {
      url: "https://mronline.org/wp-content/uploads/2018/12/lott_tabloideminciweb.pdf",
      what: "LOTTT of 2012, the ministry’s edition: arts. 72, 173, 176, 184, 190 to 200 and 336 to 340",
      kind: "statute",
      checked,
    },
    {
      url: "https://medbox.org/index.php/dl/5e148832db60a2044c2d4275",
      what: "Ley para Protección de las Familias, la Maternidad y la Paternidad of 2007: art. 9, 21 days for twins",
      kind: "statute",
      checked,
    },
    {
      url: "https://accesoalajusticia.org/reforma-a-la-ley-para-la-proteccion-de-las-familias-la-maternidad-y-la-paternidad/",
      what: "What the 2022 reform of that law changed: art. 9 isn’t in its list",
      kind: "secondary",
      checked,
    },
    {
      url: "https://accesoalajusticia.org/wp-content/uploads/2026/09/Leyes_AN_2026-11.pdf",
      what: "Laws passed in 2026, to 29 September: no labour reform",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    "The law counts every day but Sundays and holidays as a working day, and then gives two rest days a week. Here only the Worker’s own Working days count, which never gives less.",
    "Leave is to be given within 3 months of falling due, and two years’ may be put together if the Worker asks. Time checks neither, and never lets it lapse.",
    "No labour reform was found for October to December 2026, but no list of those months’ laws was either.",
    "Leave to adopt a young child isn’t in this Policy.",
    "A year’s Annual leave is earned in the year before it. Time still cuts it to a share for someone who leaves part-way through the year they take it in.",
  ],
  forEachWorker: [
    "Works in continuous shifts: add a day of Annual leave with an Adjustment for each week they worked six days.",
    "Is the father of a gravely ill baby, or the mother’s life is at risk: add 14 days to their Paternity leave with an Adjustment.",
    "Takes over the leave of a mother who has died: add what was left of it to their Paternity leave with an Adjustment that also makes its Window close later.",
    "Has their baby after the due date: add the days it was late, in whole weeks, to their Maternity leave with an Adjustment.",
    "Leaves part-way through a Leave year, after their first 12 months: give them the whole of that year’s Annual leave, not a share, with an Adjustment.",
  ],
};
