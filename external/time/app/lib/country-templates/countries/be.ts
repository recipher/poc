import type { CountryTemplate } from "../template.ts";

const checked = "2026-12-28";

export const belgium: CountryTemplate = {
  country: "BE",
  version: 2,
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
          allowance: 20,
          proRate: true,
          scalesUp: true,
          accrual: "monthly",
          canBeTaken: "nextYear",
          waitingPeriod: "none",
          carryOver: {
            tiers: [{ cap: "unlimited", expiryMonths: 12 }],
            deficitCarries: false,
            protectedBy: [
              { typeId: "sickness", expiryMonths: 24 },
              { typeId: "maternity", expiryMonths: 24 },
              { typeId: "paternity", expiryMonths: 24 },
            ],
          },
          schedulingRules: [
            {
              kind: "requirement",
              id: "main-holiday",
              length: { amount: 2, unit: "weeks" },
              season: {
                from: { day: 1, month: 5 },
                to: { day: 31, month: 10 },
              },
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
          allowance: 15,
          allowanceForSeveral: 19,
          window: { opensWeeksBefore: 8, closes: { count: 1, unit: "years" } },
          mostBlocks: null,
        },
      },
      paternity: {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "arrival",
          unit: "days",
          allowance: 20,
          allowanceForSeveral: null,
          window: { opensWeeksBefore: 0, closes: { count: 4, unit: "months" } },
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
                name: "Death of a partner, a child or a partner’s child",
                allowance: 10,
                deadline: { by: "finish", count: 1, unit: "years" },
                mostBlocks: null,
              },
              {
                name: "Death of a parent, a step-parent or a partner’s parent",
                allowance: 3,
                deadline: null,
                mostBlocks: null,
              },
              {
                name: "Death of a grandparent, a sibling or another close relative who lived with them",
                allowance: 2,
                deadline: null,
                mostBlocks: null,
              },
              {
                name: "Death of the same relative who lived elsewhere, or a short-term foster child",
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
                name: "Their own marriage or legal cohabitation",
                allowance: 2,
                deadline: null,
                mostBlocks: null,
              },
              {
                name: "The marriage of a child or another close relative",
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
      "Earned month by month in one calendar year and taken in the next, by its 31 December. 24 months more after sickness or family leave.",
    sickness: "Recorded and not counted: the law limits the pay, not the days.",
    maternity:
      "15 weeks, or up to 19 with two or more babies, from 6 weeks before the due date, or 8.",
    paternity:
      "Birth leave, within 4 months. The same for twins, and for the other mother.",
    bereavement:
      "Long-term foster children count as children. 3 of the 10 days fall between the death and the funeral.",
    marriage: "The day itself and one more that week or the next.",
  },
  sources: [
    {
      url: "https://www.ejustice.just.fgov.be/eli/loi/1971/06/28/1971062850/justel",
      what: "Annual holidays acts of 28 June 1971: arts. 3 and 17bis, on the year leave is earned in and supplementary holidays",
      kind: "statute",
      checked: "2026-12-30",
    },
    {
      url: "https://www.ejustice.just.fgov.be/eli/arrete/1967/03/30/1967033001/justel",
      what: "Royal Decree of 30 March 1967: 2 weeks from May to October, 24 months after sickness or family leave, and leave earned with an earlier employer",
      kind: "statute",
      checked: "2026-12-30",
    },
    {
      url: "https://www.socialsecurity.be/employer/instructions/dmfa/fr/latest/instructions/salary/particularcases/holidaypay.html",
      what: "The social security office, for employers: leave taken with a new employer, and its pay",
      kind: "official",
      checked: "2026-12-30",
    },
    {
      url: "https://emploi.belgique.be/fr/themes/international/detachement/conditions-de-travail-respecter-en-cas-de-detachement-en-3",
      what: "4 weeks: 20 days in a five-day week and 24 in a six-day one",
      kind: "official",
      checked,
    },
    {
      url: "https://emploi.belgique.be/fr/actualites/nouvelles-regles-sur-lincapacite-de-travail-du-travailleur-pendant-les-vacances",
      what: "Sickness during annual leave",
      kind: "official",
      checked,
    },
    {
      url: "https://emploi.belgique.be/fr/themes/jours-feries-et-conges/conge-de-maternite",
      what: "Maternity leave",
      kind: "official",
      checked,
    },
    {
      url: "https://emploi.belgique.be/fr/themes/jours-feries-et-conges/conge-de-naissance",
      what: "Birth leave: 20 days within 4 months",
      kind: "official",
      checked,
    },
    {
      url: "https://emploi.belgique.be/fr/themes/contrats-de-travail/suspension-du-contrat-de-travail/causes-de-suspension-propres-au-5",
      what: "Deaths and marriages, relative by relative",
      kind: "official",
      checked,
    },
  ],
  cannotHold: [
    "Bereavement leave has two deadlines, 3 days by the funeral and 7 within a year. Here all 10 have the year.",
    "Leave for a partner or child may start once a date is set for euthanasia. Time counts from the Occasion’s date.",
    "Five more days for parents are announced from 1 April 2027. No act for them was found, so they aren’t here.",
    "Time credit, parental leave and other career breaks aren’t in this Policy.",
  ],
  forEachWorker: [
    "Was employed before Time was in use: add what they haven’t taken of last year’s Annual leave to this Leave year with an Adjustment.",
    "Joined from another employer: they keep the leave they earned there. Take the days from their holiday certificates, less any already taken. Add what they earned last year to this Leave year with an Adjustment, and what they earned this year to the next with another. With what they earn here, neither year’s work gives more than 20 days. Payroll allows for what the earlier employer or the holiday fund has paid.",
    "Is under 18: they’re due 3 weeks in one go from May to October, not 2, which their Approver must allow.",
    "Has two or more babies and wants the longer leave: they may take up to 19 weeks. Without it, take their Maternity leave down to 17.",
    "Has a newborn who stays in hospital after the first week: add the stay, up to 24 weeks, to their Maternity leave with an Adjustment.",
    "Worked less last year than now, or starts or returns to work: ask payroll for the supplementary holidays they may add after 3 months, and add them with an Adjustment.",
  ],
};
