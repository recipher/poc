import type { CountryTemplate } from "../template.ts";

/** The day each source here was opened. */
const checked = "2026-12-28";

/** North Macedonia’s statutory minimum. */
export const northMacedonia: CountryTemplate = {
  country: "MK",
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
          wholeFirstYear: true,
          accrual: "upfront",
          waitingPeriod: "none",
          carryOver: {
            tiers: [{ cap: "unlimited", expiryMonths: 6 }],
            deficitCarries: false,
            protectedBy: [],
          },
          schedulingRules: [
            {
              kind: "requirement",
              id: "two-weeks",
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
          allowance: 40,
          allowanceForSeveral: 66,
          window: {
            opensWeeksBefore: 7,
            closes: { count: 15, unit: "months" },
          },
          mostBlocks: null,
        },
      },
      paternity: {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "arrival",
          unit: "days",
          allowance: 7,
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
          gives: { allowance: 7, deadline: null, mostBlocks: null },
        },
      },
      marriage: {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "occasion",
          unit: "days",
          proRate: false,
          gives: { allowance: 7, deadline: null, mostBlocks: null },
        },
      },
    },
  },
  about: {
    annual:
      "A new Worker has the whole year’s leave after 6 months’ work, and 2 days a month before that. Here they have it from the start.",
    sickness:
      "Recorded and not counted. No limit on the days off was confirmed.",
    maternity:
      "9 months without a break, 15 for more than one child, rounded up to weeks as 15 months is more days than Time takes. From 28 days before the due date, or 45.",
    paternity:
      "Paid leave for the father. The law names no last date: here it’s 6 months.",
    bereavement: "For a close relative.",
  },
  sources: [
    {
      url: "https://unija.com/wp-content/uploads/2026/08/zakon-za-rabotnite-odnosi-redakciski-prechisten-tekst-izvor-ministerstvo-za-ekonomija-i-trud.pdf",
      what: "Labour Relations Law, the Ministry’s consolidated text of August 2026: arts 137 to 147 and 165",
      kind: "statute",
      checked,
    },
    {
      url: "https://eurofast.eu/wp-content/uploads/2026/02/PayrollGuide2026-NorthMacedonia.pdf",
      what: "Payroll guide 2026: sickness and maternity",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    "The 7 paid days are for the whole year, for a wedding, a birth and a death together, shared out by collective agreement. Here each event has its own 7, which is more generous.",
    "The father may take the mother’s leave if she doesn’t use it.",
    "2 of the days of Annual leave are at the Worker’s own choice, with 3 days’ notice.",
    "The law gives the year’s Annual leave whole. Time cuts it to a share for someone who leaves part-way through a Leave year.",
  ],
  forEachWorker: [
    "Is an older Worker, has a disability or a physical impairment of 60% or more, or cares for a disabled child: add 3 days of Annual leave each Leave year with an Adjustment.",
    "Joins after 1 July: they have the whole year’s leave from the start. Take off what you don’t want to give beyond 2 days a month with an Adjustment.",
    "Has a baby who stays in hospital: the leave stops if a parent goes back to work, and goes on after it. Make the Window close later with an Adjustment.",
    "Takes over the mother’s leave: record it under a Type of its own.",
    "Leaves part-way through a Leave year: give them the whole of that year’s Annual leave, not a share, with an Adjustment.",
  ],
};
