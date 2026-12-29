import type { CountryTemplate } from "../template.ts";

/** The day each source here was opened. */
const checked = "2026-12-28";

/** The Dominican Republic’s statutory minimum, by the Código de Trabajo. */
export const dominicanRepublic: CountryTemplate = {
  country: "DO",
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
          allowance: 14,
          steps: {
            countFrom: "reachedIn",
            list: [{ months: 60, allowance: 18 }],
          },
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
          schedulingRules: [
            {
              kind: "requirement",
              id: "one-week",
              length: { amount: 1, unit: "weeks" },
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
          unit: "weeks",
          allowance: 14,
          allowanceForSeveral: null,
          window: { opensWeeksBefore: 7, closes: { count: 14, unit: "weeks" } },
          mostBlocks: null,
        },
      },
      paternity: {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "arrival",
          unit: "days",
          allowance: 2,
          allowanceForSeveral: null,
          window: { opensWeeksBefore: 0, closes: { count: 3, unit: "months" } },
          mostBlocks: null,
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
      marriage: {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "occasion",
          unit: "days",
          proRate: false,
          gives: { allowance: 5, deadline: null, mostBlocks: null },
        },
      },
    },
  },
  about: {
    annual:
      "14 working days after each year, with one part of at least a week. From five years the law says 18 days’ pay, and sources differ on whether that’s time off too. Here it is.",
    sickness:
      "Recorded and not counted: the contract is suspended for as long as the illness lasts.",
    maternity:
      "14 weeks, by ILO Convention 183. The Code itself still says 12.",
    paternity:
      "The Code says only “días”. They’re Working days here. It names no last day, so the Window is 3 months.",
    bereavement:
      "For a grandparent, parent, child or partner. The Code says only “días”: they’re Working days here.",
    marriage: "The Code says only “días”: they’re Working days here.",
  },
  sources: [
    {
      url: "https://transparencia.mt.gob.do/images/docs/publicaciones/codigo-de-trabajo.pdf",
      what: "Código de Trabajo, the Ministry of Labour’s edition of 2012: arts. 51, 54, 177 to 191 and 233 to 243",
      kind: "statute",
      checked,
    },
    {
      url: "https://dida.panel-dev-pys.ogtic.gob.do/wp-content/uploads/2024/05/ABC-No.-35-Sobre-Subsidio-por-Maternidad-y-Lactancia-nueva-normativa.pdf",
      what: "DIDA’s guide: 14 weeks, from 7 before the birth",
      kind: "official",
      checked,
    },
    {
      url: "https://dida.panel-dev-pys.ogtic.gob.do/wp-content/uploads/2024/05/ABC-No.-33-sobre-Subsidio-por-Enfermedad-Comun-nueva-normativa.pdf",
      what: "DIDA’s guide: the sickness subsidy",
      kind: "official",
      checked,
    },
    {
      url: "https://www.diariolibre.com/economia/que-me-corresponde-cuando-me-voy-de-vacaciones-LY8177814",
      what: "Rafael Alburquerque: 18 working days from five years",
      kind: "secondary",
      checked,
    },
    {
      url: "https://carloshernandezcontreras.com/wp-content/uploads/2020/09/Vacaciones-Anuales-Carlos-Hernandez-1997.pdf",
      what: "Carlos R. Hernández: only Sundays and Holidays are left out, and the 18 days are pay",
      kind: "secondary",
      checked,
    },
    {
      url: "https://www.diariolibre.com/politica/congreso-nacional/2026/12/24/reforma-laboral-y-policial-en-republica-dominicana-enfrentan-obstaculo/3757409",
      what: "The labour reform isn’t law on 24 December 2026",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    "The law probably counts Saturdays as working days for everyone. Here a Saturday off costs nothing, which gives about 2 days more.",
    "All of it must be taken within 6 months of the anniversary. Time doesn’t check that, and never lets it lapse.",
    "The Code was read in its 2012 edition. No later change to these articles was found.",
    "Half a day a month for a baby’s check-ups, and unpaid leave for complications of a birth, aren’t in this Policy.",
    "A year’s Annual leave is earned in the year before it. Time still cuts it to a share for someone who leaves part-way through the year they take it in.",
  ],
  forEachWorker: [
    "Works Sundays and rests on another day: add a day of Annual leave with an Adjustment for each Sunday inside it.",
    "Can’t work a whole year through no fault of theirs: add 6 days of Annual leave after 5 months, and one more for each month after, to 12.",
    "Has their baby after the due date: add the days it was late, in whole weeks, to their Maternity leave with an Adjustment.",
    "Leaves part-way through a Leave year, after their first 12 months: give them the whole of that year’s Annual leave, not a share, with an Adjustment.",
  ],
};
