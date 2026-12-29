import type { CountryTemplate } from "../template.ts";

/** The day each source here was opened. */
const checked = "2026-12-28";

/** Albania’s statutory minimum. */
export const albania: CountryTemplate = {
  country: "AL",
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
          allowance: 22,
          proRate: true,
          accrual: "monthly",
          waitingPeriod: "none",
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
        counting: { per: "none", unit: "days" },
      },
      maternity: {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "arrival",
          unit: "weeks",
          allowance: 53,
          allowanceForSeveral: 56,
          window: { opensWeeksBefore: 9, closes: { count: 56, unit: "weeks" } },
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
          gives: { allowance: 5, deadline: null, mostBlocks: null },
        },
      },
      marriage: {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "occasion",
          unit: "days",
          proRate: false,
          gives: { allowance: 5, deadline: null, mostBlocks: null },
        },
      },
    },
  },
  about: {
    annual:
      "Unused days lapse 3 years after the right to them arose. Here they last 3 years from the end of the working year.",
    sickness:
      "Recorded and not counted. No limit on the days off was confirmed.",
    maternity:
      "365 days, or 390 for more than one child, rounded up to weeks as 390 is more days than Time takes. At least 35 of them before the birth, 60 for more than one child, and 63 after it.",
    paternity:
      "For a husband or cohabiting partner. The law says only “days”, read as Working days, and names no last date: here it’s 6 months.",
    bereavement:
      "For a spouse or cohabitant, and direct ascendants and descendants. “Days” are read as Working days.",
    marriage: "“Days” are read as Working days.",
  },
  sources: [
    {
      url: "https://idp.al/wp-content/uploads/2025/04/Kodi-i-punes-LIGJ-2024.pdf",
      what: "Labour Code with Law 91/2024’s changes: arts 92, 93, 96, 104 and 130",
      kind: "statute",
      checked,
    },
    {
      url: "https://eurofast.eu/wp-content/uploads/2025/02/Payroll-Guide-2025_Albania-1.pdf",
      what: "Payroll guide 2025: sickness and maternity",
      kind: "secondary",
      checked,
    },
    {
      url: "https://cms.wageindicator.org/media/documents/decentworkcheck-albania-20250215-english-1b4109523356.pdf",
      what: "Decent Work Check 2025: maternity",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    "The father may take the maternity leave left after the first 63 days from the birth.",
    "Up to 30 days a year unpaid for a relative’s serious illness aren’t in this Policy. Give them a Type of their own.",
  ],
  forEachWorker: [
    "Takes over part of the mother’s leave: add those days, as Working days, to their Paternity leave with an Adjustment that also makes its Window close later.",
  ],
};
