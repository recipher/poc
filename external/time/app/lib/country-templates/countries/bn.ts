import type { CountryTemplate } from "../template.ts";

/** The day each source here was opened. */
const checked = "2026-12-28";

/** Brunei’s statutory minimum, by the Employment Order 2009. */
export const brunei: CountryTemplate = {
  country: "BN",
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
          allowance: 7,
          steps: {
            countFrom: "reachedIn",
            list: [
              { months: 12, allowance: 8 },
              { months: 24, allowance: 9 },
              { months: 36, allowance: 10 },
              { months: 48, allowance: 11 },
              { months: 60, allowance: 12 },
              { months: 72, allowance: 13 },
              { months: 84, allowance: 14 },
            ],
          },
          proRate: false,
          wholeFirstYear: false,
          accrual: "upfront",
          waitingPeriod: {
            length: 3,
            unit: "months",
            variant: "creditedAtEnd",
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
          allowance: 60,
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
          allowance: 15,
          allowanceForSeveral: null,
          window: { opensWeeksBefore: 4, closes: { count: 15, unit: "weeks" } },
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
      "7 days in the first 12 months and one more each year, to 14 (s.71). Nothing read cuts this for part-timers, so nobody’s is pro-rated.",
    sickness:
      "60 days a year in all, of which 14 without a stay in hospital (s.72). Both are one Type here.",
    maternity:
      "15 weeks for citizens and permanent residents, 2 before the birth and 13 after. Everyone has them here.",
  },
  sources: [
    {
      url: "https://aipalync.org/document/view/2226",
      what: "Employment Order 2009, Government Gazette: ss.71, 72 and 91",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.biposervice.com/wp-content/uploads/2022/11/BIPO-Times-November-2022-en.pdf",
      what: "15 weeks’ maternity leave for citizens and permanent residents, 9 for others, and no statutory paternity, bereavement or marriage leave",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    "Mothers who are neither citizens nor permanent residents are owed 9 weeks. Time gives them 15 too.",
    "Only 14 of the 60 days of sick leave may be taken without a stay in hospital. Time doesn’t tell them apart.",
    "The rules that give citizens 15 weeks, and the Employment (Amendment) Order 2024, weren’t read.",
    "The Order leaves out only the weekly rest day and Holidays, so whether a Saturday nobody works may use a day isn’t settled. Here it never does.",
    "The law gives the year’s Sickness whole. Time cuts it to a share for someone who leaves part-way through a Leave year.",
  ],
  forEachWorker: [
    "Isn’t a citizen or permanent resident and has a child: agree 9 weeks, of the 15 Time shows, if that’s what you give.",
    "Leaves part-way through a Leave year: give them the whole of that year’s Sickness, not a share, with an Adjustment.",
  ],
};
