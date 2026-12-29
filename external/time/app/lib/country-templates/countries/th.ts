import type { CountryTemplate } from "../template.ts";

/** The day each source here was opened. */
const checked = "2026-12-28";

/** Thailand’s statutory minimum, by the Labour Protection Act. */
export const thailand: CountryTemplate = {
  country: "TH",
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
          proRate: false,
          wholeFirstYear: false,
          accrual: "upfront",
          waitingPeriod: {
            length: 12,
            unit: "months",
            variant: "nothingUntilEnd",
          },
          carryOver: {
            tiers: [{ cap: null, expiryMonths: null }],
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
          unit: "calendarDays",
          allowance: 120,
          allowanceForSeveral: null,
          window: {
            opensWeeksBefore: 18,
            closes: { count: 18, unit: "weeks" },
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
          allowance: 15,
          allowanceForSeveral: null,
          window: {
            opensWeeksBefore: 13,
            closes: { count: 13, unit: "weeks" },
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
      "6 working days after a year’s work (s.30). Nothing read cuts this for part-timers, so nobody’s is pro-rated.",
    sickness:
      "Recorded and not counted: it lasts as long as the illness, and 30 working days a year are paid (ss.32 and 57).",
    maternity:
      "120 days, with Holidays and days off for antenatal checks inside them.",
    paternity:
      "15 days with Holidays, before the birth or within 90 days after it.",
  },
  sources: [
    {
      url: "https://faolex.fao.org/docs/pdf/tha227653.pdf",
      what: "Labour Protection Act, in English, before the change of 2025: ss.30, 32 and 57",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.tilleke.com/wp-content/uploads/2026/12/Tilleke-DNA-Legal-Comparative-Guide-Employment-2026.pdf",
      what: "Drew Network Asia and Tilleke & Gibbins, comparative employment guide, December 2026: Act No. 9, in force from 7 December 2025, for maternity and spouse’s leave",
      kind: "secondary",
      checked,
    },
    {
      url: "https://www.rajahtannasia.com/wp-content/uploads/2026/12/Regional-Employment-Law-Review-2026.pdf",
      what: "Rajah & Tann, review of 2026: the same leave under Act No. 9",
      kind: "secondary",
      checked,
    },
    {
      url: "https://www.tilleke.com/insights/two-bills-set-to-expand-leave-entitlements-and-workers-rights-in-thailand/",
      what: "The bill for 10 days’ annual leave, pending in January 2026",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    "Annual leave carries over only by agreement, so here it doesn’t.",
    "Act No. 9 was read only in law firms’ summaries. No sign was found that the bill for 10 days’ annual leave has passed.",
    "Leave for necessary business, 3 days a year, for sterilisation, military service and training isn’t here: give each a Type of its own.",
    "A year’s Annual leave is earned in the year before it. Time still cuts it to a share for someone who leaves part-way through the year they take it in.",
  ],
  forEachWorker: [
    "Has a baby with a health problem: add 15 calendar days to her Maternity leave with an Adjustment that also makes its Window close later.",
    "Agrees to carry annual leave over: add those days to the next Leave year with an Adjustment.",
    "Leaves part-way through a Leave year, after their first 12 months: give them the whole of that year’s Annual leave, not a share, with an Adjustment.",
  ],
};
