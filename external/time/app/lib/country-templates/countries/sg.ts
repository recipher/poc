import type { CountryTemplate } from "../template.ts";

/** The day each source here was opened. */
const checked = "2026-12-28";

/** Singapore’s statutory minimum. */
export const singapore: CountryTemplate = {
  country: "SG",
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
          allowance: 7,
          steps: {
            countFrom: "reachedIn",
            list: [
              { months: 12, allowance: 8 },
              { months: 24, allowance: 9 },
              { months: 36, allowance: 10 },
              { months: 48, allowance: 11 },
              { months: 60, allowance: 12 },
              { months: 72, allowance: 13 },
              { months: 84, allowance: 14 },
            ],
          },
          proRate: false,
          wholeFirstYear: false,
          accrual: "upfront",
          waitingPeriod: {
            length: 3,
            unit: "months",
            variant: "creditedAtEnd",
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
          allowance: 60,
          proRate: false,
          wholeFirstYear: true,
          accrual: "upfront",
          waitingPeriod: {
            length: 3,
            unit: "months",
            variant: "creditedAtEnd",
          },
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
          allowance: 16,
          allowanceForSeveral: null,
          window: {
            opensWeeksBefore: 4,
            closes: { count: 12, unit: "months" },
          },
          mostBlocks: null,
        },
      },
      paternity: {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "arrival",
          unit: "weeks",
          allowance: 4,
          allowanceForSeveral: null,
          window: {
            opensWeeksBefore: 0,
            closes: { count: 12, unit: "months" },
          },
          mostBlocks: null,
        },
      },
      bereavement: "none",
      marriage: "none",
    },
  },
  about: {
    annual:
      "7 days in the first year and one more each year, to 14. Nothing read cuts this for part-timers, so nobody’s is pro-rated.",
    sickness:
      "60 days a year in all, of which 14 without a stay in hospital. Both are one Type here.",
    maternity:
      "16 weeks for the mother of a citizen. The last 8 may be spread over 12 months by agreement.",
    paternity:
      "4 weeks for the married father of a citizen, taken together or, by agreement, spread over 12 months.",
  },
  sources: [
    {
      url: "https://www.mom.gov.sg/employment-practices/leave/annual-leave/eligibility-and-entitlement",
      what: "Ministry of Manpower: annual leave",
      kind: "official",
      checked,
    },
    {
      url: "https://www.mom.gov.sg/employment-practices/leave/annual-leave/special-situations",
      what: "Annual leave carried over for 12 months, for those under Part 4 of the Employment Act",
      kind: "official",
      checked,
    },
    {
      url: "https://sso.agc.gov.sg/Act/EmA1968?ProvIds=P110-#pr89-",
      what: "Employment Act 1968: s.89, sick leave",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.mom.gov.sg/employment-practices/leave/sick-leave/special-situations",
      what: "No sick leave used on rest days, holidays or days not worked",
      kind: "official",
      checked,
    },
    {
      url: "https://www.mom.gov.sg/employment-practices/leave/maternity-leave/eligibility-and-entitlement",
      what: "Maternity leave: 16 weeks or 12",
      kind: "official",
      checked,
    },
    {
      url: "https://www.mom.gov.sg/employment-practices/leave/paternity-leave",
      what: "Paternity leave",
      kind: "official",
      checked,
    },
  ],
  cannotHold: [
    "Sick leave builds up from 3 months’ service to 6. Here all of it comes at 3.",
    "Only 14 of the 60 days of sick leave may be taken without a stay in hospital. Time doesn’t tell them apart.",
    "A child who isn’t a citizen brings 12 weeks’ maternity leave and no paternity leave. Here the citizen’s figures are everyone’s.",
    "Shared parental leave, 10 weeks, and childcare leave, 6 days a year, aren’t here: give each a Type of its own.",
    "Only those under Part 4 of the Act must be let carry annual leave over. Here everyone does.",
    "The law gives the year’s Sickness whole. Time cuts it to a share for someone who leaves part-way through a Leave year.",
  ],
  forEachWorker: [
    "Has a child who isn’t a Singapore citizen: agree 12 weeks, of the 16 Time shows, if that’s what you give.",
    "Is the father of a stillborn child: he has 2 weeks of the 4 Time shows.",
    "Leaves part-way through a Leave year: give them the whole of that year’s Sickness, not a share, with an Adjustment.",
  ],
};
