import type { CountryTemplate } from "../template.ts";

/** The day each source here was opened. */
const checked = "2026-12-28";

/** Turkey’s statutory minimum. */
export const turkey: CountryTemplate = {
  country: "TR",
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
          allowance: 14,
          steps: {
            countFrom: "next",
            list: [
              { months: 61, allowance: 20 },
              { months: 180, allowance: 26 },
            ],
          },
          wholeFirstYear: false,
          accrual: "upfront",
          waitingPeriod: {
            length: 12,
            unit: "months",
            variant: "nothingUntilEnd",
          },
          carryOver: {
            tiers: [{ cap: "unlimited", expiryMonths: null }],
            deficitCarries: false,
            protectedBy: [],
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
          unit: "weeks",
          allowance: 24,
          allowanceForSeveral: 26,
          window: {
            opensWeeksBefore: 10,
            closes: { count: 26, unit: "weeks" },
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
      "14 days after a year, 20 after more than 5 years and 26 from 15. Sundays and public holidays aren’t counted, and Saturdays are. Unused days are kept for good.",
    sickness:
      "Recorded and not counted. No limit on the days off was confirmed.",
    maternity:
      "8 weeks before the birth and 16 after, with 2 more before it for more than one child.",
    paternity:
      "“Days” are read as Working days. The law names no last date: here it’s 6 months.",
    bereavement:
      "For a parent, spouse, brother, sister or child. “Days” are read as Working days.",
    marriage: "For adopting a child too. “Days” are read as Working days.",
  },
  sources: [
    {
      url: "https://www.mevzuat.gov.tr/mevzuatmetin/1.5.4857.pdf",
      what: "Labour Law 4857, consolidated: arts 53 to 56 and 74, and additional art 2",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.mondaq.com/turkey/employee-rights-labour-relations/1788028/maternity-and-paternity-leave-periods-revised-under-the-turkish-labour-code",
      what: "The longer maternity and paternity leave of May 2026",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    "Time counts Sunday as the weekly rest day. Someone who rests on another day is charged for it and not for Sunday, so a leave can cost a day more or less.",
    "After maternity leave a mother may take 6 months unpaid, or work half time for a while. Neither is in this Policy.",
    "Up to 10 days a year for treating a severely disabled or chronically ill child aren’t in this Policy. Give them a Type of their own.",
    "A year’s Annual leave is earned in the year before it. Time still cuts it to a share for someone who leaves part-way through the year they take it in.",
  ],
  forEachWorker: [
    "Is 18 or under, or 50 or over, with 5 years’ service or less: add 6 days of Annual leave each Leave year with an Adjustment, for 20 in all.",
    "Works underground: add 4 days of Annual leave each Leave year with an Adjustment.",
    "Has their baby after the due date: add the days it was late, in whole weeks, to their Maternity leave with an Adjustment.",
    "Rests on another day than Sunday: check each leave, and give back a day charged for their rest day with an Adjustment.",
    "Leaves part-way through a Leave year, after their first 12 months: give them the whole of that year’s Annual leave, not a share, with an Adjustment.",
  ],
};
