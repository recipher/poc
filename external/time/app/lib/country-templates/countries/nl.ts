import type { CountryTemplate } from "../template.ts";

/** The day each source here was opened. */
const checked = "2026-12-28";

/** The Netherlands' statutory minimum. */
export const netherlands: CountryTemplate = {
  country: "NL",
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
          scalesUp: true,
          accrual: "monthly",
          waitingPeriod: "none",
          carryOver: {
            tiers: [{ cap: "unlimited", expiryMonths: 6 }],
            deficitCarries: false,
            protectedBy: [
              { typeId: "sickness", expiryMonths: 60 },
              { typeId: "maternity", expiryMonths: 60 },
              { typeId: "paternity", expiryMonths: 60 },
            ],
          },
          schedulingRules: [
            {
              kind: "requirement",
              id: "main-holiday",
              length: { amount: 2, unit: "weeks" },
              season: {
                from: { day: 30, month: 4 },
                to: { day: 1, month: 10 },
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
          allowance: 16,
          allowanceForSeveral: 20,
          window: { opensWeeksBefore: 10, closes: { count: 1, unit: "years" } },
          mostBlocks: null,
        },
      },
      paternity: {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "arrival",
          unit: "weeks",
          allowance: 6,
          allowanceForSeveral: null,
          window: { opensWeeksBefore: 0, closes: { count: 6, unit: "months" } },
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
          gives: { allowance: null, deadline: null, mostBlocks: null },
        },
      },
      marriage: "none",
    },
  },
  about: {
    annual: "Four times the hours of a working week.",
    sickness: "Recorded and not counted: the law limits the pay, not the days.",
    maternity:
      "From 6 to 4 weeks before the due date, or 10 to 8 with two or more babies.",
    paternity:
      "Birth leave: 1 week within 4 weeks of the birth, then 5 more within 6 months. For the other mother too.",
    bereavement:
      "Calamity leave: “a short, reasonable time” without a figure. A bill for 5 days hasn’t passed.",
  },
  sources: [
    {
      url: "https://wetten.overheid.nl/BWBR0005290",
      what: "Civil Code, book 7: arts 7:634 to 7:645",
      kind: "statute",
      checked,
    },
    {
      url: "https://wetten.overheid.nl/BWBR0013008",
      what: "Work and Care Act: arts 3:1, 4:1, 4:2 and 4:2a, in the text of 1 January 2025",
      kind: "statute",
      checked,
    },
  ],
  cannotHold: [
    "Leave lapses only if the employer warned the Worker in time and they could have taken it. Time doesn’t send that notice.",
    "The first week of birth leave belongs in the first 4 weeks. Time gives all 6 weeks one Window.",
    "Parental leave and care leave aren’t in this Policy. Give each a Type of its own.",
  ],
  forEachWorker: [
    "Wasn’t warned before their leave lapsed, or couldn’t take it for another reason than those above: give it back with an Adjustment.",
    "Has their baby after the due date: add the days it was late, in whole weeks, to their Maternity leave with an Adjustment.",
    "Has a newborn who stays in hospital: check the weeks the law adds to their Maternity leave, and add them with an Adjustment.",
  ],
};
