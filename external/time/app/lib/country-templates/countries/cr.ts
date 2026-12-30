import type { CountryTemplate } from "../template.ts";

const checked = "2026-12-30";

export const costaRica: CountryTemplate = {
  country: "CR",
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
          dayCount: { days: "exceptHolidaysAndRestDay", restDay: 7 },
          allowance: 13,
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
          allowance: 123,
          allowanceForSeveral: 154,
          window: { opensWeeksBefore: 7, closes: { count: 27, unit: "weeks" } },
          mostBlocks: null,
        },
      },
      paternity: {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "arrival",
          unit: "days",
          allowance: 8,
          allowanceForSeveral: null,
          window: { opensWeeksBefore: 0, closes: { count: 4, unit: "weeks" } },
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
          gives: {
            cases: [
              {
                name: "Parent, child, spouse or partner, or a parent or child by marriage",
                allowance: 3,
                deadline: null,
                mostBlocks: null,
              },
              {
                name: "Other relative to the third degree, by blood or marriage",
                allowance: 1,
                deadline: null,
                mostBlocks: null,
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
      "Two weeks for every 50 weeks of work, to be given within the next 15 (arts. 153 and 155). Two weeks hold 12 days counted Monday to Saturday, without Holidays, so a Saturday off costs a day. It’s 13 here, as a Leave year is longer than 50 weeks. Someone who leaves before 50 weeks is owed a day for each month.",
    sickness:
      "Recorded and not counted: the Code gives leave until the Worker recovers, up to three months an illness (art. 79). That limits how long the job is held, not the days in a year.",
    maternity:
      "The month before the birth and the three after it (art. 95). 123 days is the most four months can hold. Social security’s regulation gives a month more for each extra baby (art. 40). The Window opens sooner than the law’s month, for a baby who comes late.",
    paternity:
      "Two days a week in the first four weeks after the birth (art. 95 b). By a Constitutional Chamber ruling of 2025, it’s also for the mother who didn’t give birth, in a couple of two women.",
    bereavement:
      "Working days, for a death in the family (art. 69, by Law 10589). The first degree is parents and children, by blood or marriage. The second and third take in brothers, sisters, grandparents, grandchildren, uncles, aunts, nephews and nieces.",
  },
  sources: [
    {
      url: "https://bufetedecostarica.com/codigo-de-trabajo-de-costa-rica/",
      what: "Labour Code with its changes to April 2026, on a law firm’s site: arts. 95 and 147 to 156, with a note of ruling 2025-002790",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.mtss.go.cr/elministerio/marco-legal/documentos/Codigo_Trabajo_RPL.pdf",
      what: "Labour Code (Código de Trabajo), in the Ministry of Labour’s edition with changes to Law 10211 of 2022, in Spanish: arts. 14, 79, 95 to 97, 136, 147, 148 and 153 to 161",
      kind: "statute",
      checked,
    },
    {
      url: "https://oig.cepal.org/sites/default/files/2026-10/texto-completo-1.pdf",
      what: "Law 10895 of April 2026, from the state’s law database, in Spanish, on a UN body’s site: art. 95 restated, and time for breastfeeding",
      kind: "statute",
      checked,
    },
    {
      url: "https://bufetedecostarica.com/wp-content/uploads/2026/10/ley-10589_ley-para-crear-la-licencia-remunerada-por-muerte-de_v2.pdf",
      what: "Law 10589 of 2024, on a law firm’s site, transcribed in Spanish: leave for a death",
      kind: "statute",
      checked,
    },
    {
      url: "https://bufetedecostarica.com/wp-content/uploads/2026/10/ley-10397_reforma-del-inciso-c-del-articulo-95-de-la.pdf",
      what: "Law 10397 of 2023, on a law firm’s site, in Spanish: leave where the mother dies",
      kind: "statute",
      checked,
    },
    {
      url: "https://bufetedecostarica.com/wp-content/uploads/2026/10/ley-para-el-otorgamiento-de-licencias-de-maternidad-y-paternidad-en-procesos-de-adopcion_10545.pdf",
      what: "Law 10545, on a law firm’s site, in Spanish: leave for an adoption",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.unionmedica.com/wp-content/uploads/2023/03/REG.-SEGURO-DE-SALUD.pdf",
      what: "Social security’s health insurance regulation, in a doctors’ union’s copy of 2023, in Spanish: art. 40, on twins and early births",
      kind: "statute",
      checked,
    },
    {
      url: "https://prime.tirant.com/cr/actualidad-prime/importantes-reformas-al-reglamento-del-seguro-de-salud/",
      what: "A legal publisher, November 2024: the regulation’s new art. 40 still gives a month more for a multiple birth",
      kind: "secondary",
      checked,
    },
    {
      url: "https://www.lateja.cr/empleo-costa-rica/fallecio-un-familiar-y-tiene-que-trabajar-conozca/RXL3RNI2WVGK3KDWI26OOVKB3Y/story/",
      what: "La Teja: the Ministry of Labour holds that a husband, wife or partner counts for the 3 days",
      kind: "secondary",
      checked,
    },
    {
      url: "https://delfino.cr/asamblea/proyecto/25049",
      what: "Delfino, on bill 25.049, a month’s paternity leave: out of committee in March 2026, with no vote recorded",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    "Annual leave falls due every 50 weeks, and a Leave year is 52. Two weeks every 50 come to about 12½ days a year, so here it’s 13, and nobody has less than the law gives. In the first year it comes about two weeks later than the law’s own date, and a little later each year after, though by then the extra days make up for most of it. If someone is due leave sooner, add it with an Adjustment.",
    "Annual leave is taken in one go, or in two parts at most if both agree (art. 158). Time doesn’t check that.",
    "The law gives a father no more than two days in any one week. Time doesn’t check that.",
    "After a miscarriage, or a premature birth the baby can’t survive, the Code halves Maternity leave (art. 96). Here it stays whole.",
    "If the mother dies, the father, or whoever takes charge of the baby, has paid leave to the end of the third month after the birth (art. 95 c). It isn’t here: give it a Type of its own.",
    "The Code names no leave for a marriage.",
    "Breastfeeding time, and leave to care for a dying relative or a gravely ill child under Law 7756, aren’t in this Policy.",
    "The state’s law database needs a browser to show its text, so the Code was read in the Ministry’s edition, and the laws that changed it since one by one. That a spouse counts for the 3 days rests on the press.",
    "Farms with no more than five permanent workers are largely outside the Code (art. 14). The state’s own employees have other rules, among them a month’s paternity leave. A bill to give private employees the same had no vote recorded.",
  ],
  forEachWorker: [
    "Has triplets or more: add 31 days to their Maternity leave with an Adjustment for each baby after the second.",
    "Has their baby after the due date: add the days it was late to their Maternity leave with an Adjustment.",
    "Is still ill from the pregnancy or birth when their Maternity leave ends: record it as Sickness. The law gives up to three months.",
    "Adopts a child, a man or a woman: the law gives three months from the day the child arrives. Record it as Maternity leave, and take 31 days off with an Adjustment. A couple who adopt together share the three months.",
  ],
};
