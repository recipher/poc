import type { CountryTemplate } from "../template.ts";

/** The day each source here was opened. */
const checked = "2026-12-28";

/** Guyana’s statutory minimum, by the Leave with Pay Act. */
export const guyana: CountryTemplate = {
  country: "GY",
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
          unit: "calendarDays",
          dayCount: { days: "exceptHolidaysAndRestDay", restDay: 7 },
          allowance: 12,
          accrual: "monthly",
          waitingPeriod: "none",
          carryOver: {
            tiers: [{ cap: "unlimited", expiryMonths: 3 }],
            deficitCarries: false,
            protectedBy: [],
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
          allowance: 13,
          allowanceForSeveral: null,
          window: { opensWeeksBefore: 6, closes: { count: 13, unit: "weeks" } },
          mostBlocks: null,
        },
      },
      paternity: "none",
      bereavement: "none",
      marriage: "none",
    },
  },
  about: {
    annual:
      "A day for each month worked. Every day counts but Sundays and public holidays, so a Saturday off costs one. No Worker can be made to take fewer than 6 days in a row.",
    sickness:
      "Recorded and not counted: no law gives sick leave, only National Insurance benefit.",
    maternity:
      "No law giving the leave was found. These are the 13 weeks National Insurance pays, from up to 6 weeks before the birth.",
  },
  sources: [
    {
      url: "https://mola.gov.gy/public/laws/Volume%2018%20Cap.%2091.02%20-%2096.011695529550.pdf",
      what: "Leave with Pay Act, Cap. 99:02: ss 3 to 5",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.nis.org.gy/maternity_benefit",
      what: "National Insurance: 13 weeks’ maternity benefit, and 13 more for complications",
      kind: "official",
      checked,
    },
    {
      url: "https://www.nis.org.gy/sickness_benefit",
      what: "National Insurance: sickness benefit",
      kind: "official",
      checked,
    },
  ],
  cannotHold: [
    "Leave is to be taken within 3 months of falling due, or later if both agree. Here what a Leave year ends with lasts 3 months more.",
    "No law on leave for a father, a death or a marriage was found, so there’s none here.",
  ],
  forEachWorker: [
    "Is paid by the day or the hour: they earn a day for every 20 days or 160 hours worked. Add a day of Annual leave each Leave year with an Adjustment on five days a week, or 4 days on six.",
    "Wasn’t given their Annual leave in time, or agreed to take it later: add what lapsed with an Adjustment.",
    "Is still unfit for work after 13 weeks because of the birth: add up to 13 weeks to their Maternity leave with an Adjustment that also makes its Window close later.",
  ],
};
