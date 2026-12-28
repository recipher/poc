import type { CountryTemplate } from "../template.ts";

/** The day each source here was opened. */
const checked = "2026-12-28";

/** Cyprus’s statutory minimum. */
export const cyprus: CountryTemplate = {
  country: "CY",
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
          accrual: "monthly",
          waitingPeriod: "none",
          carryOver: {
            tiers: [{ cap: "unlimited", expiryMonths: 24 }],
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
          allowance: 26,
          allowanceForSeveral: null,
          window: { opensWeeksBefore: 6, closes: { count: 36, unit: "weeks" } },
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
          window: { opensWeeksBefore: 0, closes: { count: 30, unit: "weeks" } },
          mostBlocks: 1,
        },
      },
      bereavement: "none",
      marriage: "none",
    },
  },
  about: {
    annual:
      "20 days on a five-day week and 24 on a six-day week, for 48 weeks’ work. An employer exempt from the Central Holiday Fund must give at least one more day: set 21 here if you are.",
    sickness:
      "Recorded and not counted. No limit on the days off was confirmed.",
    maternity:
      "26 weeks is the figure for a third child and later ones. For a first or second child the law gives 22: here every mother has 26, and nobody less than the law.",
    paternity:
      "2 weeks in a row. The Window’s last date was read in no law: here it’s 30 weeks after the birth.",
  },
  sources: [
    {
      url: "https://octagonpeople.com/employing-in-europe/cyprus",
      what: "Annual leave under Law 8/1967",
      kind: "secondary",
      checked,
    },
    {
      url: "https://eurofast.eu/wp-content/uploads/2026/02/PayrollGuide-2026-Cyprus-1.pdf",
      what: "Payroll guide 2026: annual leave, the Holiday Fund and sickness",
      kind: "secondary",
      checked,
    },
    {
      url: "https://global.lockton.com/us/en/news-insights/cyprus-increases-maternity-leave-entitlements",
      what: "Maternity leave of 22 and 26 weeks, and a baby in hospital",
      kind: "secondary",
      checked,
    },
    {
      url: "https://www.zenolegal.com/resources/cyprus-annual-leave",
      what: "Annual leave, public holidays and leave kept for two years",
      kind: "secondary",
      checked,
    },
    {
      url: "https://chambers.com/articles/introducing-the-new-employee-s-work-life-balance-law",
      what: "Paternity, parental and carer’s leave, Law 216(I)/2022",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    "The laws themselves couldn’t be opened: every figure here is from a secondary source. Have an adviser check them.",
    "No statutory leave for a wedding or a death was found. That isn’t proof there is none.",
    "One guide gives 25 days, not 24, on a six-day week after a year’s employment. The others don’t.",
    "Leave kept from one year to the next, for up to two years, needs an agreement. Here it always carries over.",
    "If the mother dies, the father’s leave grows by the weeks she had left.",
  ],
  forEachWorker: [
    "Has a baby in hospital: add a week to their Maternity leave for every 14 days there, 8 weeks at most, with an Adjustment.",
    "Takes parental leave: record it under a Type of its own.",
  ],
};
