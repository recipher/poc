import type { CountryTemplate } from "../template.ts";

const checked = "2026-12-30";

export const elSalvador: CountryTemplate = {
  country: "SV",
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
          wholeFirstYear: false,
          wholeLastYearFrom: "first",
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
          allowance: 16,
          allowanceForSeveral: null,
          window: { opensWeeksBefore: 8, closes: { count: 16, unit: "weeks" } },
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
          window: { opensWeeksBefore: 0, closes: { count: 3, unit: "weeks" } },
          mostBlocks: null,
        },
      },
      bereavement: {
        approval: true,
        backdating: "unlimited",
        counting: { per: "none", unit: "days" },
      },
      marriage: "none",
    },
  },
  about: {
    annual:
      "15 days after each year with the same employer (art. 177), Holidays and rest days inside them counted (art. 178). To be given within 4 months of the year’s end, or 6 where more than 100 work (art. 182).",
    sickness:
      "Recorded and not counted: the contract is suspended for as long as the illness lasts (art. 36). The Code’s 20, 40 or 60 days a year limit the pay, not the leave (art. 307).",
    maternity:
      "16 weeks, at least 10 of them after the birth (art. 309). The Window opens 2 weeks sooner, for a baby who comes late.",
    paternity:
      "For a birth or an adoption, in one go from the day of the birth or spread over the first 15 days (art. 29). The Code says only “días”: they’re Working days here.",
    bereavement:
      "For the death of a spouse, parent, grandparent, child or grandchild, or of a dependant the employer has on record. The law gives “the time necessary” and no figure, so the days are recorded and not counted. The employer must pay for 2 days a calendar month, and 15 a calendar year (art. 29).",
  },
  sources: [
    {
      url: "https://lalibertadoeste.gob.sv/wp-content/uploads/2025/05/Codigo-de-Trabajo.pdf",
      what: "Labour Code (Código de Trabajo), the Legislative Assembly’s consolidation of December 2024, on a town council’s site, in Spanish: arts. 2, 29, 36, 171, 173, 177 to 190 and 307 to 312",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.asamblea.gob.sv/sites/default/files/documents/decretos/E4C4E8EE-ABBB-4B2A-BD2D-46B8DBCE95A3.pdf",
      what: "Decree 143, from the Legislative Assembly, in Spanish: 16 weeks’ maternity leave",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.elsalvador.com/noticias/nacional/licencia-remunerada-paternidad/1278971/2026/",
      what: "elsalvador.com, a newspaper, June 2026: still 3 days’ paternity leave",
      kind: "secondary",
      checked,
    },
    {
      url: "https://www.elsalvador.com/noticias/nacional/licencia-maternidad-ministerio-trabajo/1291400/2026/",
      what: "elsalvador.com, a newspaper, 2026: still 16 weeks’ maternity leave, 10 after the birth",
      kind: "secondary",
      checked,
    },
    {
      url: "https://salariosv.com/licencia-duelo-el-salvador/",
      what: "A pay guide, updated in December 2026: leave for a death lasts as long as needed, and only the pay is limited",
      kind: "secondary",
      checked,
    },
    {
      url: "https://www.elsalvador.com/?p=1296084",
      what: "elsalvador.com, a newspaper, September 2026: the year’s reforms are about the Christmas bonus, and new working hours are still only proposed",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    "Annual leave needs 200 days worked in the year (art. 180). Here every year counts.",
    "Annual leave can’t begin on a Holiday or a rest day, and is split only for a whole workplace, if most of its Workers agree (arts. 178, 188 and 189). Time doesn’t check either.",
    "Annual leave isn’t to be saved up (art. 188). Here it never lapses, so that none is lost.",
    "Leave for a relative’s grave illness shares its paid days with leave for a death. It isn’t in this Policy: give it a Type of its own.",
    "The Code names no leave for a marriage.",
    "Paid leave for a woman who has suffered violence, for court and official business, and an hour a day for breastfeeding, aren’t in this Policy.",
    "The Code was read as it stood in December 2024. No later change to leave was found, in the press and by searching.",
    "Most of the state’s own employees are under another law (art. 2).",
    "Someone who leaves in their first year has no Annual leave here, and the Code gives none unless they’re dismissed without cause (art. 187).",
  ],
  forEachWorker: [
    "Is dismissed without cause: they’re owed pay for the part of the year they’ve worked, even in their first (art. 187). Time shows none before the year is up. Add 1¼ days for each month worked in it with an Adjustment, rounded up to a whole day.",
    "Has their baby after the due date: they keep 10 weeks after the birth. Add the days it was late, in whole weeks, to their Maternity leave with an Adjustment.",
    "Is ill from the pregnancy before their Maternity leave, or not fit to return when it ends: record it as Sickness. The law gives more time for both (arts. 309 and 312).",
    "Adopts a child, as the father: his 3 days run from the day the court’s decision is final. Give that as the Arrival’s date.",
  ],
};
