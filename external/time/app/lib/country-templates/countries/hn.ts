import type { CountryTemplate } from "../template.ts";

const checked = "2026-12-30";

export const honduras: CountryTemplate = {
  country: "HN",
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
          allowance: 10,
          steps: {
            countFrom: "reachedIn",
            list: [
              { months: 24, allowance: 12 },
              { months: 36, allowance: 15 },
              { months: 48, allowance: 20 },
            ],
          },
          proRate: true,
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
          unit: "calendarDays",
          allowance: 84,
          allowanceForSeveral: null,
          window: { opensWeeksBefore: 9, closes: { count: 14, unit: "weeks" } },
          mostBlocks: null,
        },
      },
      paternity: "none",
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
      "Working days in a row: 10 after one year with the same employer, 12 after two, 15 after three and 20 after four (art. 346). To be given within three months of the year’s end (art. 348). A part-timer has a share (Decree 45-2026, art. 12).",
    sickness:
      "Recorded and not counted: the Code holds the job for up to six months of an illness (art. 104), and sets no days for a year.",
    maternity:
      "The Code gives 10 weeks, 4 before the birth and 6 after (art. 135). Social security certifies and pays for 84 days, 42 before and 42 after, so the longer is here. The Window opens 3 weeks sooner, for a baby who comes late.",
    bereavement:
      "The Code gives leave for a proven grave family misfortune, and to go to a workmate’s funeral, and names no number of days (art. 95). So the days are recorded and not counted. The employer must pay for 2 days a calendar month, and 15 a year.",
  },
  sources: [
    {
      url: "https://amhon.hn/documentos/leyes/C%C3%B3digo_del_Trabajo.pdf",
      what: "Labour Code (Código del Trabajo), Decree 189 of 1959, in the judiciary’s consolidation with changes to about 2000, on the association of municipalities’ site, in Spanish: arts. 2, 95, 100, 104, 105, 135 to 140, 338, 339 and 345 to 355",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.tsc.gob.hn/web/leyes/Decreto-45-2026.pdf",
      what: "Part-time Employment Law, Decree 45-2026, in the Official Gazette of 28 March 2026, in Spanish: art. 12 repeats the Code’s 10, 12, 15 and 20 days, and cuts them for part-timers",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.tsc.gob.hn/web/leyes/Reglamento_de_Apliaci%C3%B3n_de_Ley_IHSS.pdf",
      what: "Regulation of the Social Security Law, on the audit court’s site, in Spanish: 42 days’ maternity pay before the birth and 42 after",
      kind: "statute",
      checked,
    },
    {
      url: "https://segib.org/wp-content/uploads/2025/11/Textos-legales_Honduras.pdf",
      what: "An intergovernmental body’s collection of Honduran law, in Spanish: art. 135 of the Code, and arts. 67 to 69 of the social security regulation",
      kind: "statute",
      checked,
    },
    {
      url: "https://hoysv.com/licencia-maternidad-honduras",
      what: "A news site, updated in December 2026: maternity leave in the Code is unchanged, and the bills to extend it aren’t law",
      kind: "secondary",
      checked,
    },
    {
      url: "https://hoysv.com/codigo-trabajo-honduras-permisos/",
      what: "A news site: the Code has no days of its own for a marriage, a birth for a father, or a death",
      kind: "secondary",
      checked,
    },
    {
      url: "https://www.tunota.com/honduras-hoy/asi-se-hace-el-cobro-de-subsidios-por-incapacidad-temporal-o-maternidad-en-el-ihss-2026-10-08",
      what: "TuNota, October 2026: social security still certifies 42 days before the birth and 42 after",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    "The Code doesn’t say in words that a relative’s death is a grave family misfortune. It’s usually taken to be one.",
    "Annual leave is taken in one go, and saved up only for up to two years, in skilled or trusted posts (arts. 350 and 351). Time doesn’t check either, and never lets it lapse.",
    "Whether a Saturday counts for someone who doesn’t work it isn’t settled. Here it doesn’t, which gives more.",
    "After a miscarriage, or a premature birth the baby can’t survive, the Code gives 2 to 4 weeks (art. 137). Here Maternity leave stays whole.",
    "The Code gives a father no leave of his own, and names none for a marriage. A bill of 2023 for paternity leave and longer maternity leave, and one of 2026 for longer leave after the birth, aren’t law.",
    "Leave for public duties and for union business, and two half hours a day for breastfeeding, aren’t in this Policy.",
    "The Code was read in an old edition. A law of March 2026 repeats its days of Annual leave. That its other articles haven’t changed rests on newer extracts and the press.",
    "Farms with no more than ten permanent workers, and the state’s own employees, are largely outside the Code (art. 2).",
  ],
  forEachWorker: [
    "Loses their job through the employer’s fault: they’re owed pay for the part of the year they’ve worked, even in their first (arts. 345 and 349). Time shows none before the year is up. Add that part of the year’s days with an Adjustment. A part-timer who leaves in their first year is owed it whatever the reason (Decree 45-2026, art. 12).",
    "Works full-time hours in fewer days a week than others: Time gives them a share, and the law doesn’t. Add the days it took off with an Adjustment to their Annual leave each Leave year.",
    "Has their baby after the due date: add the days it was late to their Maternity leave with an Adjustment.",
    "Is still ill from the pregnancy or birth when their Maternity leave ends: record it as Sickness. The law gives as long as they need (arts. 137 and 138).",
  ],
};
