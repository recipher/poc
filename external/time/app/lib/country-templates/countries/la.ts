import type { CountryTemplate } from "../template.ts";

/** The day each source here was opened. */
const checked = "2026-12-28";

/** Laos’s statutory minimum, by the Labour Law of 2013. */
export const laos: CountryTemplate = {
  country: "LA",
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
          allowance: 15,
          proRate: false,
          wholeFirstYear: false,
          accrual: "upfront",
          waitingPeriod: {
            length: 12,
            unit: "months",
            variant: "nothingUntilEnd",
          },
          carryOver: {
            tiers: [{ cap: null, expiryMonths: null }],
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
          allowance: 30,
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
          unit: "calendarDays",
          allowance: 105,
          allowanceForSeveral: 120,
          window: {
            opensWeeksBefore: 15,
            closes: { count: 18, unit: "weeks" },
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
          allowance: 3,
          allowanceForSeveral: null,
          window: { opensWeeksBefore: 1, closes: { count: 13, unit: "weeks" } },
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
          gives: { allowance: 3, deadline: null, mostBlocks: null },
        },
      },
      marriage: {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "occasion",
          unit: "days",
          proRate: false,
          gives: { allowance: 3, deadline: null, mostBlocks: null },
        },
      },
    },
  },
  about: {
    annual:
      "15 days after each year’s work (art.57). Nothing read cuts this for part-timers, so nobody’s is pro-rated.",
    sickness:
      "The law says only “days”: they’re Working days here, which never give less. 30 a year with a certificate (art.56).",
    maternity:
      "105 days, or 120 for twins, at least 42 of them after the birth.",
    paternity:
      "At least 3 days of personal leave, for a birth or a miscarriage (art.58). No dates for it were found in the law, so its Window here is a wide one.",
    bereavement:
      "At least 3 days for a parent, spouse or child, by personal leave (art.58).",
    marriage: "At least 3 days, by personal leave (art.58).",
  },
  sources: [
    {
      url: "https://asean.org/wp-content/uploads/2016/06/Labor-Law.pdf",
      what: "Labour Law 43/NA of 2013, unofficial translation: arts.56 to 58 and 98",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.tilleke.com/wp-content/uploads/2026/12/Tilleke-DNA-Legal-Comparative-Guide-Employment-2026.pdf",
      what: "Drew Network Asia and Tilleke & Gibbins, comparative employment guide, December 2026: Laos",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    "Annual leave is 18 days, not 15, in hazardous work.",
    "The law doesn’t say whether 3 days of personal leave are for each event or for a year. They’re for each here, which never gives less.",
    "Personal leave when a parent, spouse or child is in hospital, or after a natural disaster, isn’t here: give it a Type of its own.",
    "The law names no Carry-over, only pay where the employer stopped somebody taking leave.",
    "Someone paid by the day, hour or piece has sick leave only after 90 days’ work. Here nobody waits.",
    "A year’s Annual leave is earned in the year before it. Time still cuts it to a share for someone who leaves part-way through the year they take it in.",
    "The law gives the year’s Sickness whole. Time cuts it to a share for someone who leaves part-way through a Leave year.",
  ],
  forEachWorker: [
    "Works in a hazardous job: add 3 days of Annual leave each Leave year with an Adjustment.",
    "Leaves part-way through a Leave year, after their first 12 months: give them the whole of that year’s Annual leave, not a share, with an Adjustment.",
    "Leaves part-way through a Leave year: give them the whole of that year’s Sickness, not a share, with an Adjustment.",
  ],
};
