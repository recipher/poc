import type { CountryTemplate } from "../template.ts";

/** The day each source here was opened. */
const checked = "2026-12-28";

/** Serbia’s statutory minimum. */
export const serbia: CountryTemplate = {
  country: "RS",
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
          wholeFirstYear: false,
          accrual: "upfront",
          waitingPeriod: {
            length: 1,
            unit: "months",
            variant: "creditedAtEnd",
          },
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
          unit: "calendarDays",
          allowance: 365,
          allowanceForSeveral: null,
          window: { opensWeeksBefore: 7, closes: { count: 1, unit: "years" } },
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
          gives: { allowance: 5, deadline: null, mostBlocks: null },
        },
      },
      marriage: {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "occasion",
          unit: "days",
          proRate: false,
          gives: { allowance: 5, deadline: null, mostBlocks: null },
        },
      },
    },
  },
  about: {
    annual:
      "The law counts every week as five Working days. A new Worker has their share of the year, after a month’s work.",
    sickness:
      "Recorded and not counted. No limit on the days off was confirmed.",
    maternity:
      "Maternity and childcare leave together, 365 days from the day maternity leave starts, which is 28 to 45 days before the due date.",
    paternity:
      "Paid leave when his wife gives birth. The law names no last date: here it’s 6 months.",
    bereavement:
      "For a spouse, child, brother, sister, parent, adopter, adopted child or guardian.",
  },
  sources: [
    {
      url: "https://www.paragraf.rs/propisi/zakon_o_radu.html",
      what: "Labour Law, consolidated: arts 68 to 77, 94 and 94a",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.paragraf.rs/dnevne-vesti/290926/290926-vest9.html",
      what: "Changes under discussion in September 2026, not in force",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    "The 5 paid days for a wedding, a birth and a relative’s serious illness are for the whole year together. Here a wedding and a birth each have their own 5, which is more generous.",
    "The father may take the childcare part of the leave instead of the mother.",
  ],
  forEachWorker: [
    "Has a third or later child, or children for whom the law gives two years: record the second year under a Type of its own.",
    "Takes over the childcare leave: record it under a Type of its own.",
    "Cares for a relative who is seriously ill: the same 5 days a year cover it. Record it under a Type of its own.",
  ],
};
