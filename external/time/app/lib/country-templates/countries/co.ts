import type { CountryTemplate } from "../template.ts";

/** The day each source here was opened. */
const checked = "2026-12-28";

/** Colombia’s statutory minimum, by the Código Sustantivo del Trabajo. */
export const colombia: CountryTemplate = {
  country: "CO",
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
              id: "six-days",
              length: { amount: 6, unit: "days" },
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
          allowance: 18,
          allowanceForSeveral: 20,
          window: { opensWeeksBefore: 2, closes: { count: 20, unit: "weeks" } },
          mostBlocks: null,
        },
      },
      paternity: {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "arrival",
          unit: "weeks",
          allowance: 2,
          allowanceForSeveral: null,
          window: { opensWeeksBefore: 0, closes: { count: 1, unit: "years" } },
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
          gives: { allowance: 5, deadline: null, mostBlocks: 1 },
        },
      },
      marriage: "none",
    },
  },
  about: {
    annual:
      "15 of the Worker’s own working days after each year, however many days a week they work: five a week for Monday to Friday, six for Monday to Saturday.",
    sickness:
      "Recorded and not counted: it lasts as long as the health insurer’s certificate.",
    maternity:
      "18 weeks, 1 of them before the birth or 2 if a doctor says so, and 2 weeks more for twins.",
    paternity: "The law names no last day, so the Window is a year.",
    bereavement:
      "For a spouse or partner, relatives to the second degree, parents and children by marriage or adoption, and foster family.",
  },
  sources: [
    {
      url: "http://www.secretariasenado.gov.co/senado/basedoc/codigo_sustantivo_trabajo_pr006.html",
      what: "CST arts. 186 to 190: vacation",
      kind: "statute",
      checked,
    },
    {
      url: "http://www.secretariasenado.gov.co/senado/basedoc/codigo_sustantivo_trabajo_pr007.html",
      what: "CST art. 236: maternity, paternity and shared leave",
      kind: "statute",
      checked,
    },
    {
      url: "http://www.secretariasenado.gov.co/senado/basedoc/codigo_sustantivo_trabajo_pr001.html",
      what: "CST art. 57: 5 working days for a death",
      kind: "statute",
      checked,
    },
    {
      url: "http://www.secretariasenado.gov.co/senado/basedoc/ley_2466_2025.html",
      what: "Ley 2466 of 2025, read for marriage leave: it gives none",
      kind: "statute",
      checked,
    },
    {
      url: "https://accounter.co/normatividad/vacaciones-deben-computarse-segun-la-jornada-laboral-pactada-y-efectivamente-ejecutada-concepto-mintrabajo-6510-de-2026",
      what: "Ministry of Labour’s opinion 6510 of 2026, reproduced: working days follow the agreed week",
      kind: "secondary",
      checked,
    },
    {
      url: "https://siemprealdia.co/colombia/derecho-laboral/licencia-de-maternidad-y-paternidad-colombia/",
      what: "Paternity leave is still 2 weeks in 2026",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    "Paternity leave grows by a week for each point structural unemployment falls, to 5 at most. The rate is published each December. No rise for 2027 was found: check again in January.",
    "At least 6 days must be taken each year. The rest may build up for 2 years, or 4 for technical, trusted and some foreign staff. Time never lets them lapse.",
    "Bills for 12 weeks’ paternity leave and for marriage leave were pending in 2026.",
    "A year’s Annual leave is earned in the year before it. Time still cuts it to a share for someone who leaves part-way through the year they take it in.",
  ],
  forEachWorker: [
    "Works with X-rays or against tuberculosis: they have 15 days for every six months. Add 15 days of Annual leave with an Adjustment six months into each Leave year.",
    "Has a premature baby: add the weeks it came before full term to their Maternity leave with an Adjustment that also makes its Window close later.",
    "Has one child with a disability: add 2 weeks to their Maternity leave with an Adjustment.",
    "Shares the last 6 weeks of the mother’s leave: add those weeks to their Paternity leave with an Adjustment.",
    "Leaves part-way through a Leave year, after their first 12 months: give them the whole of that year’s Annual leave, not a share, with an Adjustment.",
  ],
};
