import type { CountryTemplate } from "../template.ts";

/** The day each source here was opened. */
const checked = "2026-12-28";

/** Montenegro’s statutory minimum. */
export const montenegro: CountryTemplate = {
  country: "ME",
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
          waitingPeriod: "none",
          carryOver: {
            tiers: [{ cap: "unlimited", expiryMonths: 6 }],
            deficitCarries: false,
            protectedBy: [
              { typeId: "sickness", expiryMonths: 15 },
              { typeId: "maternity", expiryMonths: null },
              { typeId: "paternity", expiryMonths: null },
            ],
          },
          schedulingRules: [
            {
              kind: "requirement",
              id: "ten-days",
              length: { amount: 10, unit: "days" },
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
          allowance: 98,
          allowanceForSeveral: null,
          window: { opensWeeksBefore: 4, closes: { count: 14, unit: "weeks" } },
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
          window: { opensWeeksBefore: 0, closes: { count: 1, unit: "months" } },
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
        counting: { per: "none", unit: "days" },
      },
    },
  },
  about: {
    annual: "20 days on a five-day week and 24 on a six-day week.",
    sickness:
      "Recorded and not counted. No limit on the days off was confirmed.",
    maternity: "28 days before the due date and 70 from the birth.",
    paternity: "From the day of the birth.",
    bereavement: "For a close member of the family.",
    marriage:
      "The law gives paid leave and leaves the days to collective agreements and contracts, so they’re recorded and not counted.",
  },
  sources: [
    {
      url: "https://wapi.gov.me/download/5708ed78-5d80-492f-89f1-daa147732dc8?version=1.0",
      what: "Labour Law, consolidated 2026 text on the Government’s site: arts 79 to 88 and 126 to 127",
      kind: "statute",
      checked,
    },
    {
      url: "https://bdkadvokati.com/montenegro-adopts-amendments-to-the-labour-act",
      what: "The changes of April 2026",
      kind: "secondary",
      checked,
    },
    {
      url: "https://www.gov.me/en/article/parental-leave-extended-to-14-months-12-months-for-mothers-two-for-fathers-implementation-upon-eu-accession",
      what: "Longer parental leave, only from accession to the EU",
      kind: "official",
      checked,
    },
  ],
  cannotHold: [
    "Leave missed for maternity, paternity or parental leave may be taken for 15 months after the return. Time keeps the days those Types covered with no last date.",
    "Parental leave after the first 70 days, until the child is a year old, isn’t in this Policy. Give it a Type of its own.",
  ],
  forEachWorker: [
    "Works shortened hours because the work is hard or harmful: add 10 days of Annual leave each Leave year with an Adjustment.",
    "Joins or leaves part-way through the year: the law counts each month begun, and half a day as a whole one. Make up what’s missing with an Adjustment.",
    "Has a premature baby, or one born after the due date: add the days it was early or late to their Maternity leave with an Adjustment that also makes its Window close later.",
    "Misses Annual leave because of parental leave or caring for a child: make up what lapses with an Adjustment.",
  ],
};
