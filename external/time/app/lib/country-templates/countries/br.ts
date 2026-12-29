import type { CountryTemplate } from "../template.ts";

/** The day each source here was opened. */
const checked = "2026-12-28";

/** Brazil’s statutory minimum, by the CLT. */
export const brazil: CountryTemplate = {
  country: "BR",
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
          allowance: 30,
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
              id: "fourteen-days",
              length: { amount: 14, unit: "days" },
            },
            { kind: "shortestBlock", length: { amount: 5, unit: "days" } },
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
          allowanceForSeveral: null,
          window: { opensWeeksBefore: 4, closes: { count: 18, unit: "weeks" } },
          mostBlocks: null,
        },
      },
      paternity: {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "arrival",
          unit: "calendarDays",
          allowance: 10,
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
          gives: { allowance: 2, deadline: null, mostBlocks: 1 },
        },
      },
      marriage: {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "occasion",
          unit: "calendarDays",
          proRate: false,
          gives: { allowance: 3, deadline: null, mostBlocks: 1 },
        },
      },
    },
  },
  about: {
    annual:
      "30 days in a row after each 12 months. If the Worker agrees, they may be split in up to 3 parts, one of at least 14 days and none under 5.",
    sickness: "Recorded and not counted: no yearly limit was found.",
    maternity:
      "From up to 28 days before the birth. A premature birth keeps all 120 days.",
    paternity:
      "10 days from 1 January 2027, by Lei 15.371 of 2026. The Window is wide, as no last day was found.",
    bereavement:
      "For a spouse, a parent, grandparent, child or grandchild, a brother or sister, or a declared dependant.",
  },
  sources: [
    {
      url: "https://www2.camara.leg.br/legin/fed/declei/1940-1949/decreto-lei-5452-1-maio-1943-415500-normaatualizada-pe.html",
      what: "CLT, the Chamber of Deputies’ updated text: arts. 130 to 137, 392 and 473",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.planalto.gov.br/ccivil_03/_ato2023-2026/2026/lei/L15371.htm",
      what: "Lei 15.371 of 2026: paternity leave from 2027",
      kind: "statute",
      checked,
    },
  ],
  cannotHold: [
    "Paternity leave rises to 15 days in 2028, and to 20 in 2029 if a budget target is met. Change this Policy then.",
    "Six or more unjustified absences in a year cut Annual leave to 24, 18 or 12 days. Here they never do.",
    "Annual leave may not start in the 2 days before a holiday or the weekly rest, and must be given within 12 months or is paid double. Time checks neither, and never lets it lapse.",
    "The days for a death or a marriage run in a row, rest days counted, as the law says “consecutivos”. Courts are said to differ, which wasn’t checked.",
    "Single paid days, such as for giving blood, aren’t in this Policy. Nor is the longer leave of firms in Empresa Cidadã, which wasn’t checked.",
    "A year’s Annual leave is earned in the year before it. Time still cuts it to a share for someone who leaves part-way through the year they take it in.",
  ],
  forEachWorker: [
    "Has a doctor’s note for more rest: add up to 2 weeks before the birth and 2 after to their Maternity leave with an Adjustment.",
    "Has a baby, or is a mother, who stays in hospital: add the stay to their Maternity or Paternity leave with an Adjustment that also makes its Window close later.",
    "Is the father of a child with a disability: add 4 days to their Paternity leave with an Adjustment.",
    "Has a child with a permanent disability from the Zika virus: add 60 days to the mother’s Maternity leave, or make the father’s Paternity leave 20 days, with an Adjustment that also makes its Window close later.",
    "Has their baby after the due date: add the days it was late to their Maternity leave with an Adjustment.",
    "Leaves part-way through a Leave year, after their first 12 months: give them the whole of that year’s Annual leave, not a share, with an Adjustment.",
  ],
};
