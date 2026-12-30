import type { CountryTemplate } from "../template.ts";

const checked = "2026-12-28";

export const france: CountryTemplate = {
  country: "FR",
  version: 2,
  lawAsOf: "2027-01-01",
  grade: "fits",
  setup: {
    leaveYear: { day: 1, month: 6 },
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
          allowance: 30,
          accrual: "monthly",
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
              length: { amount: 12, unit: "days" },
              season: {
                from: { day: 1, month: 5 },
                to: { day: 31, month: 10 },
              },
            },
            { kind: "mostInOneBlock", length: { amount: 24, unit: "days" } },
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
          allowance: 16,
          allowanceForSeveral: 34,
          window: { opensWeeksBefore: 26, closes: { count: 1, unit: "years" } },
          mostBlocks: null,
        },
      },
      paternity: {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "arrival",
          unit: "calendarDays",
          allowance: 30,
          allowanceForSeveral: 37,
          window: { opensWeeksBefore: 0, closes: { count: 6, unit: "months" } },
          mostBlocks: null,
        },
      },
      bereavement: {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "occasion",
          unit: "calendarDays",
          dayCount: { days: "exceptHolidaysAndRestDay", restDay: 7 },
          proRate: false,
          gives: {
            cases: [
              {
                name: "Death of a child under 25, or of a child who was a parent",
                allowance: 22,
                deadline: { by: "finish", count: 1, unit: "years" },
                mostBlocks: null,
              },
              {
                name: "Death of another child",
                allowance: 12,
                deadline: null,
                mostBlocks: null,
              },
              {
                name: "Death of a partner, a parent, a partner’s parent or a sibling",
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
          dayCount: { days: "exceptHolidaysAndRestDay", restDay: 7 },
          proRate: false,
          gives: {
            cases: [
              {
                name: "Their own marriage or civil partnership (PACS)",
                allowance: 4,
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
      "2.5 jours ouvrables a month, counted Monday to Saturday, so that a full week of leave uses 6. The law lets a Worker take leave as soon as it’s earned, on dates the employer agrees to.",
    sickness: "Recorded and not counted: the law limits the pay, not the days.",
    maternity:
      "6 weeks before the due date and 10 after. With twins, 12 and 22.",
    paternity:
      "3 working days’ birth leave and 25 calendar days, or 32 with two or more babies. The 2 more here hold a Sunday or a Holiday among the first 3. For the mother’s partner too.",
    bereavement:
      "Counted Monday to Saturday. The 22 days are 14 at the death and 8 days’ mourning leave within a year, also for someone under 25 in their care.",
    marriage: "Counted Monday to Saturday.",
  },
  sources: [
    {
      url: "https://code.travail.gouv.fr/code-du-travail/l3141-3",
      what: "Labour Code L3141-3: 2.5 jours ouvrables a month, 30 at most",
      kind: "statute",
      checked,
    },
    {
      url: "https://code.travail.gouv.fr/code-du-travail/l3141-12",
      what: "L3141-12: leave can be taken from the first day of work, within the rules on dates",
      kind: "statute",
      checked: "2026-12-30",
    },
    {
      url: "https://www.service-public.gouv.fr/particuliers/vosdroits/F12803",
      what: "The employer may refuse leave asked for in advance",
      kind: "official",
      checked: "2026-12-30",
    },
    {
      url: "https://code.travail.gouv.fr/code-du-travail/l3141-13",
      what: "L3141-13: leave from 1 May to 31 October",
      kind: "statute",
      checked,
    },
    {
      url: "https://code.travail.gouv.fr/code-du-travail/l3141-19-1",
      what: "L3141-19-1: 15 months after sickness",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.service-public.gouv.fr/particuliers/vosdroits/F2258",
      what: "Annual leave, splitting it, and days for children",
      kind: "official",
      checked,
    },
    {
      url: "https://code.travail.gouv.fr/code-du-travail/l3141-8",
      what: "L3141-8: 2 days for each child",
      kind: "statute",
      checked,
    },
    {
      url: "https://code.travail.gouv.fr/code-du-travail/l3141-23",
      what: "L3141-23: 1 or 2 days for splitting the main leave",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.service-public.gouv.fr/particuliers/vosdroits/F2265",
      what: "Maternity leave by number of children",
      kind: "official",
      checked,
    },
    {
      url: "https://code.travail.gouv.fr/code-du-travail/l1225-35",
      what: "L1225-35: 25 or 32 calendar days’ paternity leave",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.service-public.gouv.fr/particuliers/vosdroits/F3156",
      what: "Paternity leave, within 6 months",
      kind: "official",
      checked,
    },
    {
      url: "https://code.travail.gouv.fr/code-du-travail/l3142-4",
      what: "L3142-4: marriages, births and deaths, in jours ouvrables",
      kind: "statute",
      checked,
    },
    {
      url: "https://code.travail.gouv.fr/code-du-travail/l3142-1-1",
      what: "L3142-1-1: 8 days’ mourning leave within a year",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.service-public.gouv.fr/particuliers/vosdroits/F2278",
      what: "Leave after a death",
      kind: "official",
      checked,
    },
    {
      url: "https://code.travail.gouv.fr/actualite/conge-de-naissance-supplementaire-ce-qui-change-au-1er-juillet-2026",
      what: "The additional birth leave from 1 July 2026",
      kind: "official",
      checked,
    },
  ],
  cannotHold: [
    "Annual leave not yet earned needs an agreement: a Worker can ask for it, and the employer may refuse. Time warns, and an approver can still approve it.",
    "Leave earned while ill lasts 15 months from the day the employer tells the Worker of it. Here it’s 24 months from the Leave year’s end.",
    "The additional birth leave, 1 or 2 months for each parent in the 9 months after a birth, isn’t in this Policy. Give it a Type of its own.",
    "Maternity leave depends on how many children there are already. Here it’s the leave for a first or second child.",
    "The 8 days’ mourning leave has a year, and the 14 days at the death don’t. Here all 22 have the year.",
  ],
  forEachWorker: [
    "Is having their third child or a later one: add 10 weeks to their Maternity leave with an Adjustment.",
    "Has three or more babies at once: add 12 weeks to their Maternity leave with an Adjustment.",
    "Has an illness from the pregnancy or the birth: add up to 2 weeks before and 4 after with an Adjustment.",
    "Has a premature baby or a newborn in hospital: add the days the law gives to their Maternity or Paternity leave with an Adjustment.",
    "Has children to support and earned less than 30 days: add 2 days for each child, up to 30 in all, with an Adjustment. Someone under 21 may go over 30.",
    "Has 3 to 5 days of the first 24 left after 31 October: add 1 day of Annual leave, or 2 with 6 or more left, unless they’ve given them up.",
    "Was ill for more than the Leave year: check they still have what the law lets them take, and add it with an Adjustment.",
    "Takes the additional birth leave: record it under a Type of its own.",
  ],
};
