import type { CountryTemplate } from "../template.ts";

/** The day each source here was opened. */
const checked = "2026-12-28";

/** The United Kingdom's statutory minimum. */
export const unitedKingdom: CountryTemplate = {
  country: "GB",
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
          allowance: 20,
          proRate: true,
          wholeFirstYear: false,
          accrual: "upfront",
          waitingPeriod: "none",
          carryOver: {
            tiers: [{ cap: null, expiryMonths: null }],
            deficitCarries: false,
            protectedBy: [
              { typeId: "sickness", expiryMonths: 18 },
              { typeId: "maternity", expiryMonths: 12 },
              { typeId: "paternity", expiryMonths: 12 },
            ],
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
          unit: "weeks",
          allowance: 52,
          allowanceForSeveral: null,
          window: { opensWeeksBefore: 11, closes: { count: 1, unit: "years" } },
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
          window: { opensWeeksBefore: 0, closes: { count: 1, unit: "years" } },
          mostBlocks: 2,
        },
      },
      bereavement: {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "occasion",
          unit: "weeks",
          proRate: false,
          gives: {
            cases: [
              {
                name: "Death of a child under 18, or a stillbirth after 24 weeks",
                allowance: 2,
                deadline: { by: "finish", count: 56, unit: "weeks" },
                mostBlocks: 2,
              },
              {
                name: "Death of someone else who depended on them",
                allowance: null,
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
      "20 days, and 8 bank holidays as Fixed Holidays, make the law’s 28.",
    sickness: "Recorded and not counted: the law limits the pay, not the days.",
    maternity: "From 11 weeks before the due week.",
    paternity:
      "Two weeks together or apart. For the other mother too, and the same for twins.",
    bereavement:
      "For someone else’s death the law gives time off to deal with it, without a figure. A right to 2 weeks for any bereavement is due in April 2027.",
  },
  sources: [
    {
      url: "https://www.gov.uk/holiday-entitlement-rights",
      what: "5.6 weeks, 28 days at most, bank holidays and what carries over",
      kind: "official",
      checked,
    },
    {
      url: "https://www.legislation.gov.uk/uksi/1998/1833",
      what: "Working Time Regulations 1998",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.gov.uk/bank-holidays.json",
      what: "Bank holidays in 2027: 8 in England and Wales, 9 in Scotland and 10 in Northern Ireland",
      kind: "official",
      checked,
    },
    {
      url: "https://www.gov.uk/maternity-pay-leave/leave",
      what: "Maternity leave",
      kind: "official",
      checked,
    },
    {
      url: "https://www.gov.uk/paternity-pay-leave/leave",
      what: "Paternity leave",
      kind: "official",
      checked,
    },
    {
      url: "https://www.gov.uk/parental-bereavement-pay-leave",
      what: "Parental bereavement leave",
      kind: "official",
      checked,
    },
    {
      url: "https://www.gov.uk/government/publications/employment-rights-bill-factsheets/bereavement-paternity-and-unpaid-parental-leave",
      what: "Bereavement leave for everyone, due in April 2027",
      kind: "official",
      checked,
    },
  ],
  cannotHold: [
    "The 2 weeks for any bereavement from April 2027 aren’t here, as no regulations were found. Change the second Case once they’re made.",
    "The law’s 28 days take in the bank holidays, and stop at 28 for someone who works six days a week. Scotland has 9 in 2027 and Northern Ireland 10, more than the law asks.",
    "Leave lapses only if the employer let the Worker take it and warned them. Time doesn’t send that notice.",
    "Someone with irregular hours, or who works part of the year, earns 12.07% of the hours they work. Time doesn’t count that.",
    "Shared parental, adoption and unpaid parental leave aren’t in this Policy. Give each a Type of its own.",
  ],
  forEachWorker: [
    "Works part of the week: check that their Annual leave and the bank holidays on their days come to 5.6 of their weeks, and add the rest with an Adjustment.",
    "Has irregular hours or works part of the year: give them 12.07% of the hours they work with Adjustments.",
    "Starts partway through the year: check their Annual leave and the bank holidays left come to their share of 28 days, and add the rest with an Adjustment.",
    "Wasn’t able to take their leave, or wasn’t warned that it would lapse: give it back with an Adjustment.",
    "Loses the baby’s mother in the first year: they may be due up to 52 weeks, so add them to their Paternity leave with an Adjustment.",
    "Shares their maternity leave: record the shared leave under a Type of its own.",
  ],
};
