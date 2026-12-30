import type { CountryTemplate } from "../template.ts";

const checked = "2026-12-30";

export const guatemala: CountryTemplate = {
  country: "GT",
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
          accrual: "monthly",
          canBeTaken: "nextYear",
          waitingPeriod: "none",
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
          unit: "calendarDays",
          allowance: 84,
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
      "15 Working days after each year with the same employer (art. 130), to take within 60 days of the year’s end (art. 132). Someone who leaves is owed pay for the part of the year they’ve worked, even in their first (art. 133). It’s taken in one go, or in two parts where the work can’t spare them for long (art. 136).",
    sickness:
      "Recorded and not counted: the Code gives no yearly number of days. Its one to three months of half pay (art. 67), and social security’s 26 weeks for each illness, limit the pay and not the leave.",
    maternity:
      "30 days before the birth and 54 after. Days not taken before the birth are added after it (art. 152). The Window opens sooner than that, for a baby who comes late.",
    paternity:
      "The Code gives two days for the birth of a child, and doesn’t say when or of what kind (art. 61 ñ). They’re Working days here, and the Window is a wide one.",
    bereavement:
      "For a spouse or partner, parent or child (art. 61 ñ). The Code doesn’t say what kind of days: they’re Working days here.",
    marriage:
      "For the Worker’s own marriage (art. 61 ñ). The Code doesn’t say what kind of days: they’re Working days here.",
  },
  sources: [
    {
      url: "https://www.amsclae.gob.gt/wp-content/uploads/2026/08/10.-DECRETO-1441-CODIGO-DE-TRABAJO.pdf",
      what: "Labour Code, Decree 1441, in the National Civil Service Office’s consolidation with changes to 2017, posted by a public authority in August 2026, in Spanish: arts. 61, 66 to 68, 126, 130 to 136 and 152",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.igssgt.org/wp-content/uploads/2026/10/Acuerdo-468-Junta-Directiva-IGSS-1968-rev-2018.pdf",
      what: "Social security institute, Agreement 468, revised to 2018, in Spanish: arts. 30, 31, 34 and 38, on sick pay and maternity pay",
      kind: "statute",
      checked,
    },
    {
      url: "https://lahora.gt/nacionales/jmaldonado/2026/08/07/modificacion-del-codigo-de-trabajo-respecto-a-permiso-por-duelo-de-familiares-avanza-en-el-congreso/",
      what: "La Hora, August 2026: a bill to add grandparents, brothers and sisters to bereavement leave, out of committee",
      kind: "secondary",
      checked,
    },
    {
      url: "https://rrhh.com.gt/licencia-paternidad-guatemala/",
      what: "An HR site, December 2026: still 2 days’ paternity leave, and no reform found",
      kind: "secondary",
      checked,
    },
    {
      url: "https://www.infobae.com/guatemala/2026/06/17/el-ejecutivo-de-guatemala-sanciona-el-decreto-15-2026-contra-el-lavado-de-dinero-y-cobrara-vigencia-en-tres-meses/",
      what: "Infobae, June 2026: Decree 15-2026 is about money laundering, not leave",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    "The Code has a Worker earn a year’s Annual leave only with 150 days worked in it, sick days and paid leave included (art. 131). Here every year counts.",
    "Annual leave isn’t to be saved up from year to year, but on leaving a Worker can claim pay for what they weren’t given in the last five years (art. 136). Here it never lapses.",
    "After a miscarriage, or a premature birth the baby can’t survive, the Code halves Maternity leave (art. 152 c). Here it stays whole.",
    "An hour a day to feed a baby, for ten months after returning to work, isn’t in this Policy. Nor is paid leave to answer a court summons, or up to six days a month for union officers.",
    "A bill to give 3 days for the death of a grandparent, brother or sister left committee in August 2026. No sign was found that it’s law.",
    "Some sites say that Decree 15-2026 gives 15 days’ paternity leave. That decree is about money laundering, and the Code still gives two days.",
  ],
  forEachWorker: [
    "Has their baby after the due date: add the days it was late to their Maternity leave with an Adjustment.",
    "Is still ill from the pregnancy or birth when their Maternity leave ends: add days with an Adjustment, up to three months from the day they stopped work. Record any longer illness as Sickness.",
    "Adopts a child: the Code gives the 54 days after a birth, from the day after the child arrives. Take 30 days off their Maternity leave with an Adjustment.",
  ],
};
