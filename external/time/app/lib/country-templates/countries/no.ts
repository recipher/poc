import type { CountryTemplate } from "../template.ts";

/** The day each source here was opened. */
const checked = "2026-12-28";

/** Norway's statutory minimum. */
export const norway: CountryTemplate = {
  country: "NO",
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
          unit: "calendarDays",
          dayCount: { days: "exceptHolidaysAndRestDay", restDay: 7 },
          allowance: 25,
          wholeFirstYear: true,
          accrual: "upfront",
          waitingPeriod: "none",
          carryOver: {
            tiers: [{ cap: "unlimited", expiryMonths: 12 }],
            deficitCarries: false,
            protectedBy: [
              { typeId: "sickness", expiryMonths: 24 },
              { typeId: "maternity", expiryMonths: 24 },
              { typeId: "paternity", expiryMonths: 24 },
            ],
          },
          schedulingRules: [
            {
              kind: "requirement",
              id: "main-holiday",
              length: { amount: 18, unit: "days" },
              season: { from: { day: 1, month: 6 }, to: { day: 30, month: 9 } },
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
          allowance: 53,
          allowanceForSeveral: null,
          window: { opensWeeksBefore: 12, closes: { count: 3, unit: "years" } },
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
          window: { opensWeeksBefore: 2, closes: { count: 8, unit: "weeks" } },
          mostBlocks: null,
        },
      },
      bereavement: "none",
      marriage: "none",
    },
  },
  about: {
    annual:
      "25 virkedager, counted Monday to Saturday, so that a full week of leave uses 6. A joiner has all of them in the year they start.",
    sickness: "Recorded and not counted: the law limits the pay, not the days.",
    maternity:
      "Up to 12 weeks before the birth, the 6 weeks after it, and the rest of the 12 months the parents share.",
    paternity: "Care leave around the birth. For the other mother too.",
  },
  sources: [
    {
      url: "https://lovdata.no/dokument/NL/lov/1988-04-29-21",
      what: "Holiday Act (ferieloven): §§ 5, 7 and 9",
      kind: "statute",
      checked,
    },
    {
      url: "https://lovdata.no/dokument/NLE/lov/2005-06-17-62",
      what: "Working Environment Act, ch. 12: leave for parents",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.virke.no/arbeidsgiverstotte/ferie/ferietid-og-ferieavvikling/",
      what: "25 virkedager and what they make in working days",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    "The parents share the 12 months. Time can’t see the other parent’s part, so the mother’s Allowance has the whole of it.",
    "Each parent may take 12 months more straight after. It isn’t in this Policy: give it a Type of its own.",
    "Collective agreements usually give 5 weeks, and days for a death. The law gives neither.",
    "The law gives the year’s Annual leave whole. Time cuts it to a share for someone who leaves part-way through a Leave year.",
  ],
  forEachWorker: [
    "Starts after 30 September: they’re due only 6 days that year, so take 19 off with an Adjustment.",
    "Took leave with an earlier employer this year: take those days off with an Adjustment.",
    "Turns 60 this year, or is older: add 6 days each Leave year with an Adjustment.",
    "Shares the 12 months: add the other parent’s part to their Paternity leave with an Adjustment that also makes its Window close later.",
    "Leaves part-way through a Leave year: give them the whole of that year’s Annual leave, not a share, with an Adjustment.",
  ],
};
