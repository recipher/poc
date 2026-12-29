import type { CountryTemplate } from "../template.ts";

/** The day each source here was opened. */
const checked = "2026-12-28";

const employmentNewZealand = "https://www.employment.govt.nz";

/** New Zealand's statutory minimum, by the Holidays Act 2003. */
export const newZealand: CountryTemplate = {
  country: "NZ",
  version: 1,
  lawAsOf: "2027-01-01",
  grade: "fits",
  setup: {
    // Sick leave comes at six months and each year from then. Annual leave
    // earned monthly is right in any Leave year.
    leaveYear: { from: "startDate", months: 6 },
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
          accrual: "monthly",
          waitingPeriod: {
            length: 12,
            unit: "months",
            variant: "creditedAtEnd",
          },
          carryOver: {
            tiers: [{ cap: "unlimited", expiryMonths: null }],
            deficitCarries: true,
            protectedBy: [],
          },
        },
      },
      sickness: {
        approval: false,
        backdating: "unlimited",
        counting: {
          per: "leaveYear",
          unit: "days",
          allowance: 10,
          proRate: false,
          wholeFirstYear: false,
          accrual: "upfront",
          waitingPeriod: {
            length: 6,
            unit: "months",
            variant: "nothingUntilEnd",
          },
          carryOver: {
            tiers: [{ cap: 10, expiryMonths: 12 }],
            deficitCarries: false,
            protectedBy: [],
          },
        },
      },
      maternity: {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "arrival",
          unit: "weeks",
          allowance: 52,
          allowanceForSeveral: null,
          window: { opensWeeksBefore: 6, closes: { count: 1, unit: "years" } },
          mostBlocks: null,
        },
      },
      paternity: {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "arrival",
          unit: "weeks",
          allowance: 2,
          allowanceForSeveral: null,
          window: { opensWeeksBefore: 3, closes: { count: 5, unit: "weeks" } },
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
          gives: {
            cases: [
              {
                name: "Death of a close relative, a miscarriage or a stillbirth",
                allowance: 3,
                deadline: null,
                mostBlocks: null,
              },
              {
                name: "Another death the employer accepts as a bereavement",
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
      "4 weeks after each 12 months’ employment. Here the second year’s are earned month by month, sooner than the law asks.",
    sickness:
      "One amount for the Worker’s own illness and for caring for their partner, children or other dependants. It starts after 6 months, and up to 10 unused days carry over, for 20 at most.",
    maternity:
      "26 weeks of primary carer leave, then extended leave to 52 in all.",
    bereavement:
      "A close relative is a partner, parent, child, brother, sister, grandparent, grandchild or partner’s parent.",
  },
  sources: [
    {
      url: `${employmentNewZealand}/leave-and-holidays/annual-holidays/taking-annual-holidays`,
      what: "Annual holidays: 4 weeks after 12 months, two of them in one go, and public holidays",
      kind: "official",
      checked,
    },
    {
      url: `${employmentNewZealand}/leave-and-holidays/annual-holidays/managing-annual-holidays`,
      what: "Annual holidays: 20 days on a five-day week, which never expire",
      kind: "official",
      checked,
    },
    {
      url: `${employmentNewZealand}/leave-and-holidays/sick-leave/taking-sick-leave`,
      what: "Sick leave: 10 days after 6 months, 20 at most, never pro-rated",
      kind: "official",
      checked,
    },
    {
      url: `${employmentNewZealand}/leave-and-holidays/parental-leave/types-of-parental-leave/primary-carer-leave`,
      what: "Primary carer leave: 26 weeks, from 6 weeks before the due date",
      kind: "official",
      checked,
    },
    {
      url: `${employmentNewZealand}/leave-and-holidays/parental-leave/types-of-parental-leave/extended-leave`,
      what: "Extended leave: 52 weeks in all, by the first birthday, and sharing it",
      kind: "official",
      checked,
    },
    {
      url: `${employmentNewZealand}/leave-and-holidays/parental-leave/types-of-parental-leave/partners-leave`,
      what: "Partner’s leave: 2 weeks, from 21 days before to 21 after",
      kind: "official",
      checked,
    },
    {
      url: `${employmentNewZealand}/leave-and-holidays/bereavement-leave/taking-bereavement-leave`,
      what: "Bereavement leave: 3 days or 1, at any time",
      kind: "official",
      checked,
    },
    {
      url: `${employmentNewZealand}/news-and-updates/employment-leave-act-2026`,
      what: "The Employment Leave Act 2026, which replaces the Holidays Act on 6 August 2028 and not before",
      kind: "official",
      checked,
    },
  ],
  cannotHold: [
    "Neither Act’s own text was read, only Employment New Zealand’s pages. They don’t say whether twins change anything, so nothing is added for them.",
    "Parental leave grows with service: 26 weeks, and 1 for the partner, between 6 and 12 months. Here everyone has the higher figures, and nobody has to wait for bereavement leave.",
    "Parents may share the extended leave. Time can’t see another employer’s share of it.",
    "Unpaid leave of over a week can put off the next annual leave. Here it never does.",
    "Unpaid special leave for a pregnancy wasn’t checked, so it isn’t here.",
    "Someone may ask for at least two of their four weeks in one go, which their Approver must allow. Time doesn’t say so.",
    "The law gives the year’s Sickness whole. Time cuts it to a share for someone who leaves part-way through a Leave year.",
  ],
  forEachWorker: [
    "Works more than five days a week: add 4 days of Annual leave each Leave year with an Adjustment for each day over five.",
    "Changes how many days a week they work: check that their Annual leave is still 4 of their new weeks, and make up the rest with an Adjustment.",
    "Shares the mother’s extended leave: add those weeks to their Paternity leave with an Adjustment that also makes its Window close later.",
    "Has a baby who leaves hospital more than 21 days after the birth: make their Paternity leave’s Window close later with an Adjustment.",
    "Leaves part-way through a Leave year: give them the whole of that year’s Sickness, not a share, with an Adjustment.",
  ],
};
