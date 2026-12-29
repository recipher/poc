import type { CountryTemplate } from "../template.ts";

/** The day each source here was opened. */
const checked = "2026-12-28";

/** Pakistan’s statutory minimum, by the highest province’s figure. */
export const pakistan: CountryTemplate = {
  country: "PK",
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
          allowance: 18,
          wholeFirstYear: false,
          accrual: "upfront",
          waitingPeriod: {
            length: 12,
            unit: "months",
            variant: "nothingUntilEnd",
          },
          carryOver: {
            tiers: [{ cap: 16, expiryMonths: null }],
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
          allowance: 16,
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
          allowance: 180,
          allowanceForSeveral: null,
          window: {
            opensWeeksBefore: 26,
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
          unit: "calendarDays",
          allowance: 30,
          allowanceForSeveral: null,
          window: { opensWeeksBefore: 4, closes: { count: 13, unit: "weeks" } },
          mostBlocks: null,
        },
      },
      bereavement: "none",
      marriage: "none",
    },
  },
  about: {
    annual:
      "18 days by Punjab’s Labour Code, 14 elsewhere. Weekly days off count and Holidays don’t.",
    sickness:
      "The Factories Act says only “days”: they’re Working days here, which never give less. 16 a year in factories, and fewer in shops.",
    maternity:
      "180 days for a first birth by the federal Act of 2023, for Islamabad and federal bodies. Provinces give 12 to 16 weeks.",
    paternity:
      "30 days by the federal Act. The provinces give 7 or none. No dates for it were found in the law, so its Window here is a wide one.",
  },
  sources: [
    {
      url: "https://na.gov.pk/uploads/documents/64b10b71ea5b7_929.pdf",
      what: "Maternity and Paternity Leave Act 2023: ss.1 to 4",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.nasirlawsite.com/laws/factory.htm",
      what: "Factories Act 1934: ss.49-B to 49-I",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.nasirlawsite.com/laws/shops.htm",
      what: "Shops and Establishments Ordinance 1969: ss.14 to 16",
      kind: "statute",
      checked,
    },
    {
      url: "https://law.legumlawfirm.co/Punjab-Labour-Code/",
      what: "Punjab Labour Code 2026: ss.192 to 197",
      kind: "secondary",
      checked,
    },
    {
      url: "https://wageindicator.org/en-pk/work-in-pakistan/labour-law/maternity-and-work/maternity-leave-and-other-benefits",
      what: "Maternity leave by province: 16 weeks in Sindh, 12 elsewhere",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    "Each province has its own labour law. The highest figure of any is here for everyone: set lower ones in Region Policies.",
    "Whether Punjab’s Labour Code is in force is still disputed. Its 18 days are here either way.",
    "The federal Act gives 180 days for a first birth, 120 for a second and 90 for a third. Time gives 180 each time.",
    "In shops annual leave stops at 30 days due in all. Factories carry over 14. Here up to 16 carry over and the year’s 18 come on top.",
    "Casual leave, 10 days a year, and a widow’s leave under Punjab’s Code aren’t here: give each a Type of its own.",
    "A year’s Annual leave is earned in the year before it. Time still cuts it to a share for someone who leaves part-way through the year they take it in.",
    "The law gives the year’s Sickness whole. Time cuts it to a share for someone who leaves part-way through a Leave year.",
  ],
  forEachWorker: [
    "Was off sick this calendar year in a Leave year that runs past 31 December: on 1 January add those days back to their Sickness with an Adjustment, as the law’s year starts again then.",
    "Leaves part-way through a Leave year, after their first 12 months: give them the whole of that year’s Annual leave, not a share, with an Adjustment.",
    "Leaves part-way through a Leave year: give them the whole of that year’s Sickness, not a share, with an Adjustment.",
  ],
};
