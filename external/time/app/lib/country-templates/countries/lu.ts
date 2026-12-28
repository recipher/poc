import type { CountryTemplate } from "../template.ts";

/** The day each source here was opened. */
const checked = "2026-12-28";

/** Luxembourg's statutory minimum. */
export const luxembourg: CountryTemplate = {
  country: "LU",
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
          unit: "days",
          allowance: 26,
          proRate: true,
          accrual: "monthly",
          waitingPeriod: {
            length: 3,
            unit: "months",
            variant: "creditedAtEnd",
          },
          carryOver: {
            tiers: [{ cap: "unlimited", expiryMonths: 3 }],
            deficitCarries: false,
            protectedBy: [
              { typeId: "sickness", expiryMonths: 18 },
              { typeId: "maternity", expiryMonths: 15 },
            ],
          },
          schedulingRules: [
            {
              kind: "requirement",
              id: "main-holiday",
              length: { amount: 2, unit: "weeks" },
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
          unit: "weeks",
          allowance: 20,
          allowanceForSeveral: null,
          window: { opensWeeksBefore: 8, closes: { count: 18, unit: "weeks" } },
          mostBlocks: null,
        },
      },
      paternity: {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "arrival",
          unit: "days",
          allowance: 10,
          allowanceForSeveral: null,
          window: { opensWeeksBefore: 0, closes: { count: 2, unit: "months" } },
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
                name: "Death of a child under 18",
                allowance: 5,
                deadline: null,
                mostBlocks: null,
              },
              {
                name: "Death of a partner, or of a parent or an older child, their own or a partner’s",
                allowance: 3,
                deadline: null,
                mostBlocks: null,
              },
              {
                name: "Death of a grandparent, a grandchild or a sibling, their own or a partner’s",
                allowance: 1,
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
          unit: "days",
          proRate: false,
          gives: {
            cases: [
              {
                name: "Their own marriage",
                allowance: 3,
                deadline: null,
                mostBlocks: null,
              },
              {
                name: "Their own civil partnership (PACS)",
                allowance: 1,
                deadline: null,
                mostBlocks: null,
              },
              {
                name: "The marriage of a child",
                allowance: 1,
                deadline: null,
                mostBlocks: null,
              },
            ],
          },
        },
      },
    },
  },
  about: {
    annual:
      "A twelfth for each month, to take after 3 months in the job. A week of it never uses more than 5 days.",
    sickness: "Recorded and not counted: the law limits the pay, not the days.",
    maternity: "8 weeks before the due date and 12 after the birth.",
    paternity:
      "For the second parent, whoever they are, and the same for twins.",
    bereavement: "Taken when the death happens.",
    marriage: "Taken when it happens.",
  },
  sources: [
    {
      url: "https://guichet.public.lu/fr/entreprises/ressources-humaines/conges/annuel/conge-annuel.html",
      what: "Annual leave: 26 days, the 3 months, 2 weeks in one go and what carries over",
      kind: "official",
      checked,
    },
    {
      url: "https://guichet.public.lu/fr/citoyens/travail/conges-jours-feries/situation-personnelle/conge-extraordinaire.html",
      what: "Leave for marriages, births and deaths",
      kind: "official",
      checked,
    },
    {
      url: "https://guichet.public.lu/fr/citoyens/travail/conges-jours-feries/situation-personnelle/conge-maternite.html",
      what: "Maternity leave",
      kind: "official",
      checked,
    },
    {
      url: "https://guichet.public.lu/fr/citoyens/travail/conges-jours-feries/situation-personnelle/conge-paternite.html",
      what: "Paternity leave: 10 days within 2 months",
      kind: "official",
      checked,
    },
  ],
  cannotHold: [
    "The Labour Code’s own text wasn’t read, only the state’s pages on it.",
    "Leave left at the year’s end carries over only for work, others’ wishes or family leave. Here all of it does, to 31 March.",
    "Parental leave isn’t in this Policy. Give it a Type of its own.",
  ],
  forEachWorker: [
    "Couldn’t take all of their first year’s leave and asks to keep it: make up what lapses on 31 March, until 31 December, with an Adjustment.",
    "Works more than five days a week: a week off uses 5 days of Annual leave at most, so give back any more with an Adjustment.",
    "Has a recognised disability: add 6 days of Annual leave each Leave year with an Adjustment.",
    "Goes without 44 hours’ rest in a row each week: add 1 day of Annual leave for every 8 such weeks with an Adjustment.",
    "Has their baby after the due date: add the days it was late, in whole weeks, to their Maternity leave with an Adjustment.",
  ],
};
