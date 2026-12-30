import type { CountryTemplate } from "../template.ts";

const checked = "2026-12-28";

export const portugal: CountryTemplate = {
  country: "PT",
  version: 3,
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
          unit: "days",
          allowance: 22,
          proRate: true,
          wholeFirstYear: false,
          firstYearByMonth: { amount: 2, most: 20 },
          wholeLastYearFrom: "third",
          accrual: "upfront",
          waitingPeriod: {
            length: 6,
            unit: "months",
            variant: "creditedAtEnd",
          },
          carryOver: {
            tiers: [{ cap: "unlimited", expiryMonths: 6 }],
            deficitCarries: false,
            protectedBy: [
              { typeId: "sickness", expiryMonths: 18 },
              { typeId: "maternity", expiryMonths: 18 },
              { typeId: "paternity", expiryMonths: 18 },
            ],
          },
          schedulingRules: [
            {
              kind: "requirement",
              id: "main-holiday",
              length: { amount: 10, unit: "days" },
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
          allowance: 210,
          allowanceForSeveral: 240,
          window: { opensWeeksBefore: 5, closes: { count: 1, unit: "years" } },
          mostBlocks: null,
        },
      },
      paternity: {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "arrival",
          unit: "calendarDays",
          allowance: 42,
          allowanceForSeveral: 46,
          window: { opensWeeksBefore: 0, closes: { count: 30, unit: "weeks" } },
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
                name: "Death of a partner, a child or a stepchild",
                allowance: 20,
                deadline: null,
                mostBlocks: null,
              },
              {
                name: "Death of a parent, a partner’s parent or a child’s spouse",
                allowance: 5,
                deadline: null,
                mostBlocks: null,
              },
              {
                name: "Death of a grandparent, a grandchild or a sibling, their own or a partner’s",
                allowance: 2,
                deadline: null,
                mostBlocks: null,
              },
              {
                name: "Loss of a pregnancy",
                allowance: 3,
                deadline: null,
                mostBlocks: null,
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
          gives: { allowance: 15, deadline: null, mostBlocks: 1 },
        },
      },
    },
  },
  about: {
    annual:
      "All 22 fall due on 1 January. In the first year it’s 2 days for each full month, 20 at most, to take after 6 months (art. 239). Someone who starts on 1 January has 20 too.",
    sickness: "Recorded and not counted: the law limits the pay, not the days.",
    maternity:
      "Initial parental leave: 150, 180 or 210 days, which the parents share. Up to 30 may come before the birth, and the 42 after it are the mother’s.",
    paternity:
      "The father’s own leave: 28 days in the first 42 and 14 more beside the mother’s, by the law for leave from 1 January 2027.",
    bereavement:
      "In days in a row, as the Supreme Court counts them. The labour inspectorate counts working days.",
    marriage: "15 days in a row around the wedding.",
  },
  sources: [
    {
      url: "https://www.pgdlisboa.pt/leis/lei_mostra_articulado.php?tabela=leis&artigo_id=&nid=1047&ficha=201&pagina=&nversao=&so_miolo=",
      what: "Labour Code, as last changed by Law 32/2025: arts 237 to 251, on annual leave and absences",
      kind: "statute",
      checked: "2026-12-30",
    },
    {
      url: "https://www.occ.pt/sites/default/files/public/2026-06/Guia_Pratico_junho2026.pdf",
      what: "Parental guide of June 2026: twins, premature babies and the loss of a pregnancy",
      kind: "secondary",
      checked,
    },
    {
      url: "https://www.deco.proteste.pt/dinheiro/emprego/noticias/faleceu-familiar-quantos-dias-faltar-trabalho",
      what: "20 and 5 days for a death",
      kind: "secondary",
      checked,
    },
    {
      url: "https://www.cuatrecasas.com/pt/portugal/laboral-1/art/contagem-dos-dias-de-faltas-por-falecimento-de-familiar-1",
      what: "The Supreme Court on calendar days",
      kind: "secondary",
      checked,
    },
    {
      url: "https://portugal.gov.pt/gc25/comunicacao/noticias/parlamento-aprova-alargamento-da-licenca-parental-e-jornada-continua-no-setor-privado",
      what: "The 2027 parental law, passed: up to 210 days, and 28 and 14 for the father",
      kind: "official",
      checked,
    },
    {
      url: "https://www.plataformamedia.com/2026/12/22/seguro-promulga-alargamento-da-licenca-parental-cinco-meses-pagos-a-100-passam-a-ser-garantidos-a-partir-de-2027/",
      what: "The same law, promulgated on 21 December 2026 for leave from 1 January 2027",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    "The 2027 parental law wasn’t found in the official gazette. Its figures here are from the government’s page and the press, so check them once it’s published.",
    "The parents share the initial leave. Time can’t see the other parent’s part, so the mother’s Allowance has the whole of it.",
    "The longer leave to age 6 isn’t in this Policy. Give it a Type of its own.",
    "In the first year the law gives 2 days for each month, and says a month must be a full one only for work of under 6 months (art. 239). Time counts full months throughout.",
    "The 6 months’ wait is only for the first year’s days: the next year’s 22 fall due on 1 January (arts. 237 and 239). Time shows neither until the 6 months are over, so it warns about Leave that someone who started after June may already take. Approvers may approve it.",
    "Nobody may take more than 30 days of Annual leave in the calendar year after the one they started in, what’s left of their first year’s included (art. 239). Time doesn’t limit it, so Approvers watch it.",
  ],
  forEachWorker: [
    "Leaves in their first 6 months: the law owes them 2 days of Annual leave for each full month (art. 239). Time gives none before the 6 months are over, so add them with an Adjustment.",
    "Leaves after 6 months, but in the Leave year they started in or the one after it: the law holds their Annual leave, over both, to a share of 22 days a year for the time they worked (art. 245). Time gives 2 days for each full month of the first and a share of the second, which can be about 2 days more or less. Put it right with an Adjustment.",
    "Takes part of the initial leave as the father: add it to their Paternity leave with an Adjustment that also makes its Window close later.",
    "Has three or more babies at once: add 30 days to the Maternity leave and 4 to the Paternity leave for each child after the second, with an Adjustment.",
    "Has a baby before 33 weeks, or one who stays in hospital: add 30 days, or the days the law gives, to their Maternity leave with an Adjustment.",
    "Loses someone when they work under the inspectorate’s count: check whether working days would give them more, and add the rest with an Adjustment.",
    "Leaves part-way through a Leave year, from their third on: the law adds a share for the months worked since 1 January to the whole of that year’s Annual leave. Check it, and pay it or add it with an Adjustment.",
  ],
};
