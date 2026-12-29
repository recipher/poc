import type { CountryTemplate } from "../template.ts";

/** The day each source here was opened. */
const checked = "2026-12-28";

/** Bolivia’s statutory minimum. */
export const bolivia: CountryTemplate = {
  country: "BO",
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
          steps: {
            countFrom: "reachedIn",
            list: [
              { months: 60, allowance: 20 },
              { months: 120, allowance: 30 },
            ],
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
            tiers: [{ cap: null, expiryMonths: null }],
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
          allowance: 90,
          allowanceForSeveral: null,
          window: { opensWeeksBefore: 7, closes: { count: 13, unit: "weeks" } },
          mostBlocks: null,
        },
      },
      paternity: {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "arrival",
          unit: "days",
          allowance: 3,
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
          gives: { allowance: 3, deadline: null, mostBlocks: 1 },
        },
      },
    },
  },
  about: {
    annual:
      "15 working days after each year, 20 from the fifth and 30 from the tenth. A Worker may take them in up to 3 parts a year, and up to 5 of them as half days.",
    sickness:
      "Recorded and not counted: no yearly limit was found in the labour law.",
    maternity:
      "45 days before the birth and 45 after. The mother may move days from before it to after.",
    bereavement: "For a parent, spouse, brother, sister or child.",
  },
  sources: [
    {
      url: "https://bolivia.infoleyes.com/norma/798/decreto-supremo-3150",
      what: "DS 3150: working days, and the scale by service",
      kind: "statute",
      checked,
    },
    {
      url: "https://bolivia.infoleyes.com/norma/1162/decreto-supremo-17288",
      what: "DS 17288: 15, 20 and 30 days",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.lexivox.org/norms/BO-DS-N4709.html",
      what: "DS 4709: parts, half days and when leave may build up",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.lexivox.org/norms/BO-DS-N4708.html",
      what: "DS 4708: a death and a marriage",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.lexivox.org/norms/BO-DS-N1212.html",
      what: "DS 1212: 3 working days for a birth",
      kind: "statute",
      checked,
    },
    {
      url: "https://mintrabajo.gob.bo/wp-content/uploads/2025/10/GRANDES-DERECHOS-LABORALES-WEB.pdf",
      what: "The Ministry of Labour’s guide: maternity, and moving days after the birth",
      kind: "official",
      checked,
    },
  ],
  cannotHold: [
    "Time doesn’t check that Annual leave is in at most 3 parts.",
    "Whether a Saturday counts for someone who doesn’t work it isn’t settled. Here it doesn’t, which gives more.",
    "How long sick leave lasts wasn’t found.",
    "Paid time for cancer screening, for a child’s serious illness and for a birthday isn’t in this Policy.",
    "A year’s Annual leave is earned in the year before it. Time still cuts it to a share for someone who leaves part-way through the year they take it in.",
  ],
  forEachWorker: [
    "Couldn’t take their Annual leave because the employer made no rota or refused it, or agreed in writing to keep it: add what lapsed to the next Leave year with an Adjustment.",
    "Has their baby after the due date: add the days it was late to their Maternity leave with an Adjustment.",
    "Leaves part-way through a Leave year, after their first 12 months: give them the whole of that year’s Annual leave, not a share, with an Adjustment.",
  ],
};
