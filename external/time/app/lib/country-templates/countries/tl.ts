import type { CountryTemplate } from "../template.ts";

/** The day each source here was opened. */
const checked = "2026-12-28";

/** Timor-Leste’s statutory minimum, by the Labour Code of 2012. */
export const timorLeste: CountryTemplate = {
  country: "TL",
  version: 1,
  lawAsOf: "2027-01-01",
  grade: "fits",
  setup: {
    leaveYear: { from: "startDate", months: 0 },
    holidays: { kind: "fixed" },
    timesheet: null,
    entries: {
      annual: {
        approval: true,
        backdating: "none",
        counting: {
          per: "leaveYear",
          unit: "days",
          allowance: 12,
          proRate: false,
          wholeFirstYear: false,
          accrual: "upfront",
          waitingPeriod: {
            length: 12,
            unit: "months",
            variant: "nothingUntilEnd",
          },
          carryOver: {
            tiers: [{ cap: "unlimited", expiryMonths: 12 }],
            deficitCarries: false,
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
          allowance: 12,
          proRate: false,
          wholeFirstYear: true,
          accrual: "upfront",
          waitingPeriod: "none",
          carryOver: {
            tiers: [{ cap: null, expiryMonths: null }],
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
          allowance: 12,
          allowanceForSeveral: null,
          window: {
            opensWeeksBefore: 13,
            closes: { count: 12, unit: "weeks" },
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
          allowance: 5,
          allowanceForSeveral: null,
          window: { opensWeeksBefore: 0, closes: { count: 4, unit: "weeks" } },
          mostBlocks: null,
        },
      },
      bereavement: {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "leaveYear",
          unit: "days",
          allowance: 3,
          proRate: false,
          wholeFirstYear: true,
          accrual: "upfront",
          waitingPeriod: "none",
          carryOver: {
            tiers: [{ cap: null, expiryMonths: null }],
            deficitCarries: false,
            protectedBy: [],
          },
        },
      },
      marriage: {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "leaveYear",
          unit: "days",
          allowance: 3,
          proRate: false,
          wholeFirstYear: true,
          accrual: "upfront",
          waitingPeriod: "none",
          carryOver: {
            tiers: [{ cap: null, expiryMonths: null }],
            deficitCarries: false,
            protectedBy: [],
          },
        },
      },
    },
  },
  about: {
    annual:
      "12 working days for each year worked, to take in the 12 months after it (art.32). Nothing read cuts this for part-timers, so nobody’s is pro-rated.",
    sickness:
      "The Code says only “days”: they’re Working days here, which never give less. 12 a year with a certificate (art.33).",
    maternity:
      "12 weeks, 10 of them after the birth (art.59). The Window opens early for those told by a doctor to stop work.",
    paternity:
      "5 working days after the birth (art.60). No dates for it were found in the law, so its Window here is a wide one.",
    bereavement:
      "3 days a year, which also cover marriage and community or religious events (art.33).",
    marriage: "From the same 3 days a year as bereavement (art.33).",
  },
  sources: [
    {
      url: "https://www.mj.gov.tl/jornal/public/docs/2012/traducao/Lei_do_Trabalho.pdf",
      what: "Labour Code, Law 4/2012, in Portuguese and Tetum: arts.25 to 33, 59 and 60",
      kind: "statute",
      checked,
    },
  ],
  cannotHold: [
    "Marriage, bereavement and community or religious events share 3 days a year. Time can’t share one amount between Types, so marriage and bereavement have 3 each.",
    "Whether a Saturday nobody works may use a working day isn’t settled. Here it never does.",
    "Days off for community or religious events, and for working students to study, aren’t here: give each a Type of its own.",
    "A year’s Annual leave is earned in the year before it. Time still cuts it to a share for someone who leaves part-way through the year they take it in.",
    "The law gives the year’s Sickness, Bereavement leave and Marriage leave whole. Time cuts them to a share for someone who leaves part-way through a Leave year.",
  ],
  forEachWorker: [
    "Is told by a doctor to stop work earlier than 2 weeks before the birth: add those weeks to her Maternity leave with an Adjustment.",
    "Loses the pregnancy: put in that day as the Arrival’s date, so that the Window runs from it. She has 4 weeks.",
    "Marries and is bereaved in one year: agree the 3 days in all, if that’s what you give, as Time shows 3 for each.",
    "Leaves part-way through a Leave year, after their first 12 months: give them the whole of that year’s Annual leave, not a share, with an Adjustment.",
    "Leaves part-way through a Leave year: give them the whole of that year’s Sickness, Bereavement leave and Marriage leave, not a share, with an Adjustment.",
  ],
};
