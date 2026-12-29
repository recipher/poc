import type { CountryTemplate } from "../template.ts";

/** The day each source here was opened. */
const checked = "2026-12-28";

/** Argentina’s statutory minimum, by the Ley de Contrato de Trabajo. */
export const argentina: CountryTemplate = {
  country: "AR",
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
          unit: "calendarDays",
          allowance: 14,
          steps: {
            countFrom: "reachedIn",
            list: [
              { months: 60, allowance: 21 },
              { months: 120, allowance: 28 },
              { months: 240, allowance: 35 },
            ],
          },
          wholeFirstYear: true,
          accrual: "upfront",
          waitingPeriod: "none",
          carryOver: {
            tiers: [{ cap: "unlimited", expiryMonths: 5 }],
            deficitCarries: false,
            protectedBy: [],
          },
          schedulingRules: [
            { kind: "shortestBlock", length: { amount: 7, unit: "days" } },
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
          unit: "calendarDays",
          proRate: false,
          gives: {
            cases: [
              {
                name: "Death of a spouse, partner, child or parent",
                allowance: 3,
                deadline: null,
                mostBlocks: 1,
              },
              {
                name: "Death of a brother or sister",
                allowance: 1,
                deadline: null,
                mostBlocks: 1,
              },
            ],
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
          gives: { allowance: 10, deadline: null, mostBlocks: 1 },
        },
      },
    },
  },
  about: {
    annual:
      "Counted in days in a row, with service taken on 31 December. Each year’s is to be taken by 31 May of the next.",
    sickness:
      "Recorded and not counted: the law keeps pay for 3 to 12 months of each illness, by service and dependants, and then holds the job for a year.",
    maternity:
      "45 days before the birth and 45 after. The mother may keep as few as 10 for before it.",
    paternity:
      "The law gives 2 days in a row, at least one of them a working day. They’re Working days here, so a birth at a weekend needs nothing more. It names no last day, so the Window is 3 months.",
  },
  sources: [
    {
      url: "https://www.argentina.gob.ar/normativa/nacional/ley-20744-25552/actualizacion",
      what: "Ley de Contrato de Trabajo 20.744 as amended: arts. 150 to 164, 177, 183 and 208",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.rsm.global/argentina/sites/default/files/media/documents/Bolet%C3%ADn%20RSM%20Argentina%20-%20Nuevo%20fallo%20Ley%20de%20Modernizaci%C3%B3n%20Laboral.pdf",
      what: "RSM: Ley 27.802 back in force while the courts decide on it",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    "Someone who works less than half the year’s working days gets 1 day for every 20 worked. Here they get the whole amount.",
    "Leave starts on a Monday, or the next working day after a holiday, and falls in summer at least once every 3 years. Time checks neither.",
    "Ley 27.802 of 2026, which lets leave be split into parts of 7 days or more, is still before the courts. No amount here depends on it.",
    "That holidays count is read from the law’s “días corridos”: it doesn’t say so.",
    "A mother may take 3 to 6 months’ unpaid leave after her maternity leave (art. 183). It isn’t in this Policy.",
  ],
  forEachWorker: [
    "Is bereaved just before days off that leave no working day in their leave: add one day with an Adjustment.",
    "Agrees to move up to a third of their Annual leave to the next year’s: add it there with an Adjustment.",
    "Was ill or on Maternity leave until 31 May: make up the Annual leave that lapsed with an Adjustment.",
    "Has their baby after the due date: add the days it was late to their Maternity leave with an Adjustment.",
  ],
};
