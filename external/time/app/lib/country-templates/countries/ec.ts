import type { CountryTemplate } from "../template.ts";

/** The day each source here was opened. */
const checked = "2026-12-28";

/** One more day for each year past the fifth, to 30 (art. 69). */
const extraDays = Array.from({ length: 15 }, (_, index) => ({
  months: (6 + index) * 12,
  allowance: 16 + index,
}));

/** Ecuador’s statutory minimum, by the Código del Trabajo. */
export const ecuador: CountryTemplate = {
  country: "EC",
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
          allowance: 15,
          steps: { countFrom: "reachedIn", list: extraDays },
          wholeFirstYear: false,
          accrual: "upfront",
          waitingPeriod: {
            length: 12,
            unit: "months",
            variant: "nothingUntilEnd",
          },
          carryOver: {
            tiers: [{ cap: "unlimited", expiryMonths: 36 }],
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
          unit: "calendarDays",
          allowance: 84,
          allowanceForSeveral: 94,
          window: {
            opensWeeksBefore: 12,
            closes: { count: 14, unit: "weeks" },
          },
          mostBlocks: null,
        },
      },
      paternity: {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "arrival",
          unit: "calendarDays",
          allowance: 15,
          allowanceForSeveral: 20,
          window: { opensWeeksBefore: 0, closes: { count: 2, unit: "months" } },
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
          gives: { allowance: 3, deadline: null, mostBlocks: null },
        },
      },
      marriage: "none",
    },
  },
  about: {
    annual:
      "15 days in a row after each year, every day counting. A Worker may save up to three years’ leave and take it in the fourth.",
    sickness: "Recorded and not counted: no yearly limit was found.",
    maternity:
      "12 weeks, and 10 days more for twins. The Code doesn’t say when it starts, so the Window is wide.",
    paternity: "15 days from the birth, 20 for twins.",
    bereavement:
      "For a spouse or partner and relatives to the second degree, by blood or marriage. The Code says only “días”: they’re Working days here.",
  },
  sources: [
    {
      url: "https://faolex.fao.org/docs/pdf/ecu213857.pdf",
      what: "Código del Trabajo, as amended to April 2015: arts. 42, 69 to 76 and 152",
      kind: "statute",
      checked,
    },
    {
      url: "https://esacc.corteconstitucional.gob.ec/storage/api/v1/10_DWL_FL/eyJjYXJwZXRhIjoicm8iLCJ1dWlkIjoiZGJlZDBkMDYtYzYzMy00NjY3LWJjYzktMWQ3Y2ZkYTA5MDc4LnBkZiJ9",
      what: "Registro Oficial of 29 May 2026: the Constitutional Court’s rulings 15-23-IN/26 and 1150-23-JP/26, on art. 152 as it stands and on paternity leave",
      kind: "official",
      checked,
    },
    {
      url: "https://ccq.ec/wp-content/uploads/2023/07/ConLabJun23.pdf",
      what: "Quito Chamber of Commerce: what the care law of 2023 changed",
      kind: "secondary",
      checked,
    },
    {
      url: "https://www.extra.ec/noticia/politica/asamblea-aprueba-reformas-codigo-ninez-rechaza-ampliar-licencia-maternidad-171687.html",
      what: "22 December 2026: maternity leave stays at 12 weeks",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    "The Code’s whole text was read only as it stood in April 2015. Later changes were checked for births, and not for Annual leave.",
    "The employer may pay the extra days for service instead of giving them. Here they’re always given.",
    "Unpaid leave to care for a child after maternity leave isn’t in this Policy.",
    "A year’s Annual leave is earned in the year before it. Time still cuts it to a share for someone who leaves part-way through the year they take it in.",
  ],
  forEachWorker: [
    "Is under 16: add 5 days of Annual leave each Leave year with an Adjustment. At 16 or 17, add 3.",
    "Is the father of a baby born by caesarean, but not of twins: add 5 days to their Paternity leave with an Adjustment.",
    "Is the father of a premature baby, or one who needs special care: add 8 days to their Paternity leave with an Adjustment.",
    "Is the father of a baby with a severe disability or a degenerative, terminal or irreversible illness: make their Paternity leave 25 days with an Adjustment.",
    "Leaves part-way through a Leave year, after their first 12 months: give them the whole of that year’s Annual leave, not a share, with an Adjustment.",
  ],
};
