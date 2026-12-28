import type { CountryTemplate } from "../template.ts";

/** The day each source here was opened. */
const checked = "2026-12-28";

/** Malta's statutory minimum. */
export const malta: CountryTemplate = {
  country: "MT",
  version: 1,
  lawAsOf: "2027-01-01",
  grade: "workaround",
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
          unit: "hours",
          // 4 weeks and 32 hours, 192 at 40 hours a week, and 8 for each public
          // holiday on a weekend: 1 May, 15 August and 25 December in 2027.
          allowance: 12960,
          proRate: true,
          scalesUp: true,
          accrual: "monthly",
          waitingPeriod: "none",
          carryOver: {
            tiers: [{ cap: "unlimited", expiryMonths: 12 }],
            deficitCarries: false,
            protectedBy: [
              { typeId: "sickness", expiryMonths: 24 },
              { typeId: "maternity", expiryMonths: 24 },
            ],
          },
        },
      },
      sickness: {
        approval: false,
        backdating: "unlimited",
        counting: {
          per: "leaveYear",
          unit: "hours",
          allowance: 4800,
          proRate: true,
          scalesUp: true,
          wholeFirstYear: false,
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
          allowance: 18,
          allowanceForSeveral: null,
          window: {
            opensWeeksBefore: 18,
            closes: { count: 30, unit: "weeks" },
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
          allowance: 10,
          allowanceForSeveral: null,
          window: { opensWeeksBefore: 0, closes: { count: 8, unit: "weeks" } },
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
                name: "Death of a child under 18",
                allowance: 7,
                deadline: null,
                mostBlocks: null,
              },
              {
                name: "Death of another close relative",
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
          unit: "days",
          proRate: false,
          gives: { allowance: 3, deadline: null, mostBlocks: null },
        },
      },
    },
  },
  about: {
    annual:
      "216 hours in 2027 at 40 hours a week: 192, and 8 for each of the 3 public holidays on a weekend.",
    sickness:
      "80 hours a calendar year at 40 hours a week. Joiners have their share.",
    maternity:
      "4 weeks before the due date and 6 after the birth, and the other 8 on either side.",
    paternity:
      "Straight after the birth. For the other parent, whoever they are.",
    bereavement: "The 7 days are 3 and 4 more for a child.",
  },
  sources: [
    {
      url: "https://legislation.mt/eli/sl/452.87/eng/pdf",
      what: "Organisation of Working Time Regulations, reg. 8: annual leave",
      kind: "statute",
      checked,
    },
    {
      url: "https://legislation.mt/eli/cap/252/eng/pdf",
      what: "National Holidays Act: the 14 public holidays",
      kind: "statute",
      checked,
    },
    {
      url: "https://legislation.mt/eli/sl/452.101/eng/pdf",
      what: "Minimum Special Leave Entitlement Regulations: sickness, deaths and marriage",
      kind: "statute",
      checked,
    },
    {
      url: "https://legislation.mt/eli/sl/452.91/eng/pdf",
      what: "Protection of Maternity Regulations: 18 weeks",
      kind: "statute",
      checked,
    },
    {
      url: "https://legislation.mt/eli/sl/452.125/eng/pdf",
      what: "Work-Life Balance Regulations: 10 days’ paternity leave",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.mondaq.com/legal-update-uniform-bereavement-and-marriage-leave-entitlements-across-all-sectors/1829964",
      what: "L.N. 144/2026: the same bereavement and marriage leave in every sector",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    "Each public holiday on a Saturday or Sunday adds a day of annual leave. Change the Allowance each December for the year to come: 192 hours and 8 for each.",
    "Only half the annual leave may carry over, once, and only by agreement. Here all of it does.",
    "Sectors with a Wage Regulation Order may give more sick leave. Check yours.",
    "Parental and carer’s leave aren’t in this Policy. Give each a Type of its own.",
  ],
  forEachWorker: [
    "Works a five-day week of other than 40 hours: check their hours are in proportion to 216 a year, and add what’s missing with an Adjustment.",
    "Has a rest day other than Saturday or Sunday: add 8 hours of Annual leave for each public holiday that falls on it with an Adjustment.",
    "Is off work for an injury there: record it apart from Sickness, as the law gives up to a year for it.",
  ],
};
