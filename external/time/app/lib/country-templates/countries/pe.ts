import type { CountryTemplate } from "../template.ts";

/** The day each source here was opened. */
const checked = "2026-12-28";

/** Peru’s statutory minimum, in the general private regime. */
export const peru: CountryTemplate = {
  country: "PE",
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
              id: "eight-days",
              length: { amount: 8, unit: "days" },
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
          allowance: 98,
          allowanceForSeveral: 128,
          window: { opensWeeksBefore: 7, closes: { count: 19, unit: "weeks" } },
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
          allowanceForSeveral: 20,
          window: { opensWeeksBefore: 1, closes: { count: 3, unit: "months" } },
          mostBlocks: 1,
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
                name: "Death in the region where the Worker works",
                allowance: 5,
                deadline: null,
                mostBlocks: 1,
              },
              {
                name: "Death in another region",
                allowance: 8,
                deadline: null,
                mostBlocks: 1,
              },
            ],
          },
        },
      },
      marriage: "none",
    },
  },
  about: {
    annual:
      "30 calendar days after each year, holidays and rest days counted. A Worker may ask to split it: 15 days in one go, or as 7 and 8, and the rest down to single days.",
    sickness:
      "Recorded and not counted: 20 days a year is the employer’s share of the pay, not a limit on the leave.",
    maternity:
      "49 days before the birth and 49 after, and 30 more for twins. Days from before may move after.",
    paternity:
      "10 days in a row, 20 for twins. When it may start wasn’t checked, so the Window is wide.",
    bereavement:
      "For a spouse or partner, parent, child, brother or sister. The law gives up to 3 days more for a death elsewhere.",
  },
  sources: [
    {
      url: "https://busquedas.elperuano.pe/api/visor_html/1690481-1",
      what: "DLeg 1405, amending DLeg 713: 30 calendar days after a year",
      kind: "statute",
      checked,
    },
    {
      url: "https://busquedas.elperuano.pe/api/visor_html/1738190-4",
      what: "DS 002-2019-TR: arts. 4, 7 and 8, on holidays inside the leave and splitting it",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.essalud.gob.pe/maternidad/",
      what: "EsSalud: 98 days, and 30 more",
      kind: "official",
      checked,
    },
    {
      url: "https://www.gob.pe/institucion/sunafil/noticias/1407863-atencion-padre-trabajador-conoce-en-que-casos-se-amplia-la-licencia-por-paternidad",
      what: "SUNAFIL: paternity leave of 10, 20 and 30 days",
      kind: "official",
      checked,
    },
    {
      url: "https://www.elperuano.pe/noticia/192330-trabajadores-del-sector-privado-contaran-con-5-dias-de-licencia-por-fallecimiento-de-familiar",
      what: "Ley 31602: 5 days for a death, and up to 3 more",
      kind: "official",
      checked,
    },
    {
      url: "https://www.essalud.gob.pe/incapacidad-temporal/",
      what: "EsSalud: its subsidy starts after 20 days",
      kind: "official",
      checked,
    },
    {
      url: "https://www.sunat.gob.pe/orientacion/mypes/regimenLaboral.html",
      what: "SUNAT: 15 days’ leave in registered micro and small firms",
      kind: "official",
      checked,
    },
    {
      url: "https://sueldojusto.pe/blog/permisos-especiales-laborales-peru/",
      what: "No marriage leave in the private sector",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    "A year counts only with 210 days worked on a five-day week, or 260 on six. Here every year counts.",
    "A registered micro or small firm gives 15 days’ Annual leave, not 30. Give its Account a Policy of its own.",
    "Annual leave is to be taken in the year after it’s earned. Time never lets it lapse.",
    "Leave for a close relative’s grave illness, and to care for someone with a disability, wasn’t checked, so it isn’t here.",
    "A year’s Annual leave is earned in the year before it. Time still cuts it to a share for someone who leaves part-way through the year they take it in.",
  ],
  forEachWorker: [
    "Is the father of a premature baby: add 10 days to their Paternity leave with an Adjustment.",
    "Is the father of a baby with a terminal illness or a severe disability, or the mother has grave complications: make their Paternity leave 30 days with an Adjustment.",
    "Has one baby with a disability: add 30 days to their Maternity leave with an Adjustment.",
    "Has their baby after the due date: add the days it was late to their Maternity leave with an Adjustment.",
    "Leaves part-way through a Leave year, after their first 12 months: give them the whole of that year’s Annual leave, not a share, with an Adjustment.",
  ],
};
