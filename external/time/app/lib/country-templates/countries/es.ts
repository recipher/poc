import type { CountryTemplate } from "../template.ts";

/** The day each source here was opened. */
const checked = "2026-12-28";

/** Spain's statutory minimum. */
export const spain: CountryTemplate = {
  country: "ES",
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
          allowance: 30,
          accrual: "monthly",
          waitingPeriod: "none",
          carryOver: {
            tiers: [{ cap: null, expiryMonths: null }],
            deficitCarries: false,
            protectedBy: [
              { typeId: "sickness", expiryMonths: 18 },
              { typeId: "maternity", expiryMonths: null },
              { typeId: "paternity", expiryMonths: null },
            ],
          },
          schedulingRules: [
            { kind: "notice", length: { amount: 2, unit: "months" } },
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
          unit: "weeks",
          allowance: 20,
          allowanceForSeveral: 21,
          window: { opensWeeksBefore: 4, closes: { count: 8, unit: "years" } },
          mostBlocks: null,
        },
      },
      paternity: {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "arrival",
          unit: "weeks",
          allowance: 20,
          allowanceForSeveral: 21,
          window: { opensWeeksBefore: 0, closes: { count: 8, unit: "years" } },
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
                name: "Death of a partner, a parent or a child",
                allowance: 10,
                deadline: { by: "start", count: 4, unit: "weeks" },
                mostBlocks: null,
              },
              {
                name: "Death of a grandparent, a sibling, an in-law or another second-degree relative",
                allowance: 3,
                deadline: { by: "start", count: 4, unit: "weeks" },
                mostBlocks: null,
              },
              {
                name: "Death of one of those relatives that needs travel",
                allowance: 5,
                deadline: { by: "start", count: 4, unit: "weeks" },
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
      "30 calendar days a year, weekends and public holidays in them counting, with dates known 2 months ahead.",
    sickness: "Recorded and not counted: the law limits the pay, not the days.",
    maternity:
      "Birth leave: 6 weeks at the birth, 11 within a year and 3 until the child is 8. Up to 4 may come before the due date.",
    paternity: "The same 20 weeks for the other parent.",
    bereavement: "Counted in working days.",
    marriage: "For registering a partnership too.",
  },
  sources: [
    {
      url: "https://www.boe.es/buscar/act.php?id=BOE-A-2015-11430",
      what: "Workers’ Statute (Estatuto de los Trabajadores), arts 37, 38 and 48, in the text in force",
      kind: "statute",
      checked,
    },
    {
      url: "https://cuestioneslaborales.es/convalidado-permiso-duelo-10-dias-nacimiento-20-semanas/",
      what: "Parliament’s approval of the 10 days for a death and the 20 weeks",
      kind: "secondary",
      checked,
    },
    {
      url: "https://www.boe.es/buscar/act.php?id=BOE-A-2015-11724",
      what: "General Social Security Act, art. 169: sickness",
      kind: "statute",
      checked,
    },
  ],
  cannotHold: [
    "17 of the 20 weeks end a year after the birth, and only 3 last until the child is 8. Time has one Window, so Approvers watch the 17.",
    "Parental leave of 8 weeks until the child is 8 isn’t in this Policy. Give it a Type of its own.",
    "Collective agreements often give annual leave in working days, 22 or 23. They mustn’t come to less than this.",
  ],
  forEachWorker: [
    "Is the only parent: give them 34 weeks of birth leave, 14 more, with an Adjustment.",
    "Has three or more babies at once, or a baby with a disability: add the week the law gives for each with an Adjustment. An only parent has both parents’ weeks.",
    "Has a premature baby, or one who stays in hospital for over a week: add the stay, up to 13 weeks, with an Adjustment.",
  ],
};
