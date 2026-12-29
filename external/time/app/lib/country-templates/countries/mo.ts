import type { CountryTemplate } from "../template.ts";

/** The day each source here was opened. */
const checked = "2026-12-28";

/** Macau’s statutory minimum, by Law 7/2008 as Law 9/2026 changes it. */
export const macau: CountryTemplate = {
  country: "MO",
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
          allowance: 6,
          steps: {
            countFrom: "reachedIn",
            list: [
              { months: 24, allowance: 7 },
              { months: 48, allowance: 8 },
              { months: 72, allowance: 9 },
              { months: 96, allowance: 10 },
              { months: 120, allowance: 11 },
              { months: 144, allowance: 12 },
            ],
          },
          proRate: false,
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
          allowance: 45,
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
          allowance: 90,
          allowanceForSeveral: null,
          window: { opensWeeksBefore: 5, closes: { count: 13, unit: "weeks" } },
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
          window: { opensWeeksBefore: 28, closes: { count: 5, unit: "weeks" } },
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
          gives: {
            cases: [
              {
                name: "Death of a spouse, parent, child or spouse’s parent",
                allowance: 3,
                deadline: null,
                mostBlocks: 1,
              },
              {
                name: "Death of the child’s mother in childbirth or after it, for the father",
                allowance: 12,
                deadline: null,
                mostBlocks: 1,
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
          gives: { allowance: 6, deadline: null, mostBlocks: 1 },
        },
      },
    },
  },
  about: {
    annual:
      "6 days after a year, and one more every 2 years to 12: the scale of 1 January 2027. Nothing read cuts this for part-timers, so nobody’s is pro-rated.",
    sickness:
      "45 separate days a calendar year, or 30 in a row (art.50). Only the 45 are counted.",
    maternity: "60 days straight after the birth, and 30 before or after it.",
    paternity:
      "Together or apart, from the third month of pregnancy to 30 days after the birth.",
    bereavement:
      "Working days in a row, for a spouse or a first-degree relative by blood or marriage.",
    marriage: "6 working days in a row.",
  },
  sources: [
    {
      url: "https://zh.wikisource.org/wiki/%E7%AC%AC7/2008%E8%99%9F%E6%B3%95%E5%BE%8B",
      what: "Law 7/2008 consolidated to Law 9/2026, in Chinese, an unofficial copy: arts.46 to 56-A",
      kind: "statute",
      checked,
    },
    {
      url: "https://global.lockton.com/us/en/news-insights/macau-increases-maternity-leave-and-annual-leave",
      what: "Law 9/2026: its dates and its scale of annual leave",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    "How service before 2027 counts for the new scale isn’t settled in what was read. Here all of it counts.",
    "Two years’ annual leave may build up, but only by agreement. Here unused days last a year.",
    "Leave to help family urgently, up to 12 working days a year, and 2 for an adoption, aren’t here: give each a Type of its own.",
    "The gazetted text couldn’t be opened, only an unofficial copy of it.",
    "A year’s Annual leave is earned in the year before it. Time still cuts it to a share for someone who leaves part-way through the year they take it in.",
    "The law gives the year’s Sickness whole. Time cuts it to a share for someone who leaves part-way through a Leave year.",
  ],
  forEachWorker: [
    "Was off sick this calendar year in a Leave year that runs past 31 December: on 1 January add those days back to their Sickness with an Adjustment, as the law’s year starts again then.",
    "Is off sick for over 30 days in a row: the law’s other limit is reached, which Time doesn’t show.",
    "Loses the pregnancy: put in that day as the Arrival’s date, so that the Window runs from it. After 3 months’ pregnancy she has 21 to 90 days, as a doctor says.",
    "Leaves part-way through a Leave year, after their first 12 months: give them the whole of that year’s Annual leave, not a share, with an Adjustment.",
    "Leaves part-way through a Leave year: give them the whole of that year’s Sickness, not a share, with an Adjustment.",
  ],
};
