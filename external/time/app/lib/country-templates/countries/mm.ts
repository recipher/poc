import type { CountryTemplate } from "../template.ts";

/** The day each source here was opened. */
const checked = "2026-12-28";

/** Myanmar’s statutory minimum. */
export const myanmar: CountryTemplate = {
  country: "MM",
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
          allowance: 10,
          wholeFirstYear: false,
          accrual: "upfront",
          waitingPeriod: {
            length: 12,
            unit: "months",
            variant: "nothingUntilEnd",
          },
          carryOver: {
            tiers: [{ cap: "unlimited", expiryMonths: 36 }],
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
          waitingPeriod: {
            length: 6,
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
          allowance: 14,
          allowanceForSeveral: 18,
          window: { opensWeeksBefore: 6, closes: { count: 14, unit: "weeks" } },
          mostBlocks: null,
        },
      },
      paternity: {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "arrival",
          unit: "days",
          allowance: 15,
          allowanceForSeveral: null,
          window: { opensWeeksBefore: 1, closes: { count: 13, unit: "weeks" } },
          mostBlocks: null,
        },
      },
      bereavement: "none",
      marriage: "none",
    },
  },
  about: {
    annual:
      "10 days in a row after 12 months. Days off and Holidays inside them count.",
    sickness:
      "The law says only “days”: they’re Working days here, which never give less. 30 a year after 6 months’ service.",
    maternity: "6 weeks before the birth and 8 after, and 4 more for twins.",
    paternity:
      "For fathers insured under the Social Security Law. The law says only “days”: they’re Working days here, which never give less. No dates for it were found in the law, so its Window here is a wide one.",
  },
  sources: [
    {
      url: "https://www.madeinmyanmar.eu/files/uploads/2018_leave_and_holiday_rules_english.pdf",
      what: "Leave and Holiday Rules 2018, courtesy translation: rr.4 to 6 and 22 to 37",
      kind: "statute",
      checked,
    },
    {
      url: "https://thinyanant.com/law/leave-holidays-act-1951",
      what: "Leave and Holidays Act 1951, as amended to 2014, in Burmese: s.6",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.icnl.org/wp-content/uploads/Myanmar_socsec.pdf",
      what: "Social Security Law 2012, the draft in English: ss.25 and 28",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.tilleke.com/insights/managing-employees-myanmar-pay-time-and-other-requirements-0/5/",
      what: "4 more weeks for twins and 15 days’ paternity leave, under the Social Security Law",
      kind: "secondary",
      checked,
    },
    {
      url: "https://www.tilleke.com/wp-content/uploads/2026/12/Tilleke-DNA-Legal-Comparative-Guide-Employment-2026.pdf",
      what: "Drew Network Asia and Tilleke & Gibbins, comparative employment guide, December 2026: Myanmar",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    "Annual leave carries over, for up to 3 years, only by agreement. Here it always does.",
    "A month with under 20 days worked takes a day off annual leave. Here it never does.",
    "The extra weeks for twins and paternity leave are for those insured. Here everyone has them.",
    "The Social Security Law was read in a draft of its text, and a law firm’s page gives the same figures.",
    "Casual leave, 6 days a year with none carried over, isn’t here: give it a Type of its own.",
    "A year’s Annual leave is earned in the year before it. Time still cuts it to a share for someone who leaves part-way through the year they take it in.",
    "The law gives the year’s Sickness whole. Time cuts it to a share for someone who leaves part-way through a Leave year.",
  ],
  forEachWorker: [
    "Loses the pregnancy: put in that day as the Arrival’s date, so that the Window runs from it. She has up to 6 weeks.",
    "Leaves part-way through a Leave year, after their first 12 months: give them the whole of that year’s Annual leave, not a share, with an Adjustment.",
    "Leaves part-way through a Leave year: give them the whole of that year’s Sickness, not a share, with an Adjustment.",
  ],
};
