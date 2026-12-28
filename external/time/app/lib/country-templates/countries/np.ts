import type { CountryTemplate } from "../template.ts";

/** The day each source here was opened. */
const checked = "2026-12-28";

/** Nepal’s statutory minimum, by the Labour Act 2017. */
export const nepal: CountryTemplate = {
  country: "NP",
  version: 1,
  lawAsOf: "2027-01-01",
  grade: "workaround",
  setup: {
    leaveYear: { day: 16, month: 7 },
    holidays: { kind: "fixed" },
    timesheet: null,
    entries: {
      annual: {
        approval: true,
        backdating: "none",
        counting: {
          per: "leaveYear",
          unit: "days",
          allowance: 18.5,
          proRate: true,
          accrual: "monthly",
          waitingPeriod: "none",
          carryOver: {
            tiers: [{ cap: 90, expiryMonths: null }],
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
          allowance: 12,
          proRate: false,
          wholeFirstYear: false,
          accrual: "upfront",
          waitingPeriod: "none",
          carryOver: {
            tiers: [{ cap: 45, expiryMonths: null }],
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
          allowanceForSeveral: null,
          window: {
            opensWeeksBefore: 12,
            closes: { count: 14, unit: "weeks" },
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
          allowance: 15,
          allowanceForSeveral: null,
          window: { opensWeeksBefore: 1, closes: { count: 13, unit: "weeks" } },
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
          gives: { allowance: 13, deadline: null, mostBlocks: null },
        },
      },
      marriage: "none",
    },
  },
  about: {
    annual:
      "Home leave, a day for every 20 of the time worked. 18.5 is the most a year gives, and up to 90 days build up (ss.43 and 49).",
    sickness:
      "The Act says only “days”: they’re Working days here, which never give less. 12 a year, a share of them in the first, building up to 45.",
    maternity: "At least 2 weeks before the birth and 6 after it (s.45).",
    paternity:
      "The Act says only “days”: they’re Working days here, which never give less. No dates for it were found in the law, so its Window here is a wide one.",
    bereavement:
      "Mourning leave, for those who observe it. The Act says only “days”: they’re Working days here, which never give less.",
  },
  sources: [
    {
      url: "https://faolex.fao.org/docs/pdf/NEP225978.pdf",
      what: "Labour Act 2017, Law Commission’s English: ss.40 to 51",
      kind: "statute",
      checked,
    },
  ],
  cannotHold: [
    "Home leave is earned by time worked. Everyone has a flat 18.5 here, the most the rate gives.",
    "The Act stops home leave at 90 days and sick leave at 45, and pays out the rest. Here that many carry over and the new year’s come on top.",
    "The Leave year follows Nepal’s own calendar. 16 July is right to within a day.",
    "The Labour Rules 2018 weren’t found, so whether Holidays inside home leave count isn’t settled. Here they never do.",
  ],
  forEachWorker: [
    "Is told by a doctor to rest longer after the birth: add a month, as 5 weeks, to her Maternity leave with an Adjustment that also makes its Window close later.",
    "Is left with a newborn when the mother dies: he has the rest of her 60 paid days, so add them to his Paternity leave with an Adjustment.",
    "Has a contract that names another Leave year: put them on an Account Policy with that one.",
  ],
};
