import type { CountryTemplate } from "../template.ts";

/** The day each source here was opened. */
const checked = "2026-12-28";

/** The Maldives’ statutory minimum, by the Employment Act. */
export const maldives: CountryTemplate = {
  country: "MV",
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
          dayCount: { days: "exceptHolidays" },
          allowance: 30,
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
          allowance: 60,
          allowanceForSeveral: null,
          window: { opensWeeksBefore: 9, closes: { count: 9, unit: "weeks" } },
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
          window: { opensWeeksBefore: 0, closes: { count: 1, unit: "weeks" } },
          mostBlocks: null,
        },
      },
      bereavement: "none",
      marriage: "none",
    },
  },
  about: {
    annual:
      "30 days after each year, begun within 12 months. Weekly days off count and Holidays don’t (ss.39 and 41).",
    sickness:
      "The Act says only “days”: they’re Working days here, which never give less. 30 in each year of employment, 15 of them without a certificate.",
    maternity:
      "60 days, from 30 days before the expected date at the earliest. The Window opens sooner for those who are ill.",
    paternity:
      "3 days from the birth (s.48). The Act says only “days”: they’re Working days here, which never give less.",
  },
  sources: [
    {
      url: "https://trade.gov.mv/wp-content/uploads/2023/05/employment-act-2-2008-en.pdf",
      what: "Employment Act 2/2008, official English consolidation: ss.39 to 49",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.ctlstrategies.com/wp-content/uploads/2026/03/20260319_Client-Advisory_9th-Amendment-to-Employment-Act.pdf",
      what: "The ninth amendment, of 14 March 2026, which changes no amount of leave",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    "The Act never says that the 30 days of annual leave are calendar days. It gives back only public holidays, so they’re read that way.",
    "It gives back a public holiday only on a day that would have been worked. Here every Holiday is left out.",
    "Family responsibility leave, 10 days a year, and 5 days for a child’s circumcision aren’t here: give each a Type of its own.",
    "Either parent may take up to a year unpaid after maternity leave. It isn’t here.",
    "A year’s Annual leave is earned in the year before it. Time still cuts it to a share for someone who leaves part-way through the year they take it in.",
    "The law gives the year’s Sickness whole. Time cuts it to a share for someone who leaves part-way through a Leave year.",
  ],
  forEachWorker: [
    "Is ill after the birth, or their baby is: add 28 calendar days to their Maternity leave with an Adjustment that also makes its Window close later.",
    "Leaves part-way through a Leave year, after their first 12 months: give them the whole of that year’s Annual leave, not a share, with an Adjustment.",
    "Leaves part-way through a Leave year: give them the whole of that year’s Sickness, not a share, with an Adjustment.",
  ],
};
