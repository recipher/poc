import type { CountryTemplate } from "../template.ts";

/** The day each source here was opened. */
const checked = "2026-12-28";

/** Portugal's statutory minimum. */
export const portugal: CountryTemplate = {
  country: "PT",
  version: 1,
  lawAsOf: "2027-01-01",
  grade: "workaround",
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
      "All 22 fall due on 1 January. In the first year it’s 2 days for each month, 20 at most, after 6 months.",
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
      url: "https://www.cm-mgrande.pt/cmmgrande/uploads/document/file/3851/lei_7_2009.pdf",
      what: "Labour Code, in an older consolidation: arts 238 to 251",
      kind: "statute",
      checked,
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
    "A joiner is due 2 days a month, and Time gives a share of 22.",
    "The 2027 parental law wasn’t found in the official gazette. Its figures here are from the government’s page and the press, so check them once it’s published.",
    "The parents share the initial leave. Time can’t see the other parent’s part, so the mother’s Allowance has the whole of it.",
    "The longer leave to age 6 isn’t in this Policy. Give it a Type of its own.",
    "The year’s Annual leave falls due whole on 1 January, for the year before. Time still cuts it to a share for someone who leaves part-way through a Leave year.",
  ],
  forEachWorker: [
    "Starts after 1 January: bring their first year’s Annual leave to 2 days for each month, 20 at most, with an Adjustment.",
    "Takes part of the initial leave as the father: add it to their Paternity leave with an Adjustment that also makes its Window close later.",
    "Has three or more babies at once: add 30 days to the Maternity leave and 4 to the Paternity leave for each child after the second, with an Adjustment.",
    "Has a baby before 33 weeks, or one who stays in hospital: add 30 days, or the days the law gives, to their Maternity leave with an Adjustment.",
    "Loses someone when they work under the inspectorate’s count: check whether working days would give them more, and add the rest with an Adjustment.",
    "Leaves part-way through a Leave year, after the one they started in: give them the whole of that year’s Annual leave, not a share, with an Adjustment. The law adds a share for the months worked since 1 January: check it, and pay it or add it.",
  ],
};
