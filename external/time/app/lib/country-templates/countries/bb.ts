import type { CountryTemplate } from "../template.ts";

const checked = "2026-12-30";

/** Barbados’s statutory minimum, by the Holidays with Pay Act and the Family Leave Act of 2025. */
export const barbados: CountryTemplate = {
  country: "BB",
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
          allowance: 15,
          steps: {
            countFrom: "reachedIn",
            list: [{ months: 48, allowance: 20 }],
          },
          proRate: true,
          scalesUp: true,
          accrual: "monthly",
          canBeTaken: "nextYear",
          waitingPeriod: "none",
          carryOver: {
            tiers: [{ cap: "unlimited", expiryMonths: null }],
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
          allowance: 14,
          allowanceForSeveral: 17,
          window: {
            opensWeeksBefore: 14,
            closes: { count: 17, unit: "weeks" },
          },
          mostBlocks: 1,
        },
      },
      paternity: {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "arrival",
          unit: "weeks",
          allowance: 3,
          allowanceForSeveral: null,
          window: { opensWeeksBefore: 0, closes: { count: 6, unit: "months" } },
          mostBlocks: 2,
        },
      },
      bereavement: "none",
      marriage: "none",
    },
  },
  about: {
    annual:
      "3 weeks after each year with the same employer, and 4 weeks from 5 years (s.4). The Step comes in the fifth Leave year, for leave taken in the sixth. Someone who leaves after 3 months is owed a share for the year they’re in (s.7).",
    sickness:
      "Recorded and not counted: no law was found that gives sick leave. Any days come from the contract, a collective agreement or custom.",
    maternity:
      "14 weeks, or 17 for more than one baby: at least 6 before the due date if she wants them, and at least 8 after the birth (s.6). Weeks not taken before are taken after. The Act asks for 12 months’ employment first (s.4). Here nobody has to wait.",
    paternity:
      "3 weeks, in one go, or 2 weeks in the first 3 months and one before the child is 6 months old (s.7). The Act asks for 12 months’ employment and 4 weeks’ notice (s.5). Here nobody has to wait.",
  },
  sources: [
    {
      url: "https://governmentprintery.gov.bb/gazette-october-30-2025-part-a-vol-clx-no-114-with-act-25/",
      what: "Family Leave Act, 2025-25, in the Official Gazette of 30 October 2025: ss. 4 to 8 and 16, in force from 1 June 2025",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.barbadosparliament.com/uploads/bill_resolution/217bcfff92801cf6161396052a89d85e.pdf",
      what: "Holidays with Pay Bill, 2017, the text of 23 January 2017 that Parliament passed: ss. 2 and 4 to 8",
      kind: "statute",
      checked,
    },
    {
      url: "https://barbadosparliament.com/bills/details/179",
      what: "Parliament: the Holidays with Pay Bill passed both Houses in January 2017, with no amendment found",
      kind: "official",
      checked,
    },
    {
      url: "https://governmentprintery.gov.bb/the-online-gazette/",
      what: "The Official Gazette’s listing to 22 December 2026: no later Act on leave found",
      kind: "official",
      checked,
    },
    {
      url: "https://www.barbadosparliament.com/uploads/bill_resolution/28601e67ca4cd024137c48f875457e27.pdf",
      what: "Minimum Wage Bill, 2017: older wage orders stay in force until revoked",
      kind: "official",
      checked,
    },
    {
      url: "https://vacationtracker.io/leave-laws/north-america/barbados/",
      what: "Vacation Tracker, 2026: no law on sick leave or bereavement leave",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    "Annual leave is to be given within 6 months of falling due, unless both agree to put it off and the Chief Labour Officer consents (s.4). Here it never lapses.",
    "Annual leave is one unbroken period unless both agree to split it (s.4). Time doesn’t say so.",
    "A year counts only with 208 days worked, or 150 for someone not paid by the week, fortnight or month (s.2). Here every year counts.",
    "The law gives Paternity leave once in any 12 months. Time gives it for each Arrival.",
    "The Holidays with Pay Act was read as the Bill Parliament passed, not as the Act was printed.",
    "Older wage orders, such as the one for shop assistants, may still set terms of their own. None of them was read. Check them for a shop.",
    "No law was found on leave for a death or a marriage, so there’s none here.",
  ],
  forEachWorker: [
    "Has her baby after the due date: add the days it was late to her Maternity leave with an Adjustment.",
    "Starts Maternity leave more than 6 weeks before the birth: she keeps at least 8 weeks after it. Add any days she’s short of with an Adjustment.",
    "Is ill because of the birth, or has a newborn who needs special medical care: add up to 6 weeks, as a doctor recommends, with an Adjustment that also makes the Window of her Maternity leave close later (s.8).",
    "Loses the baby’s mother in or just after the birth: add 3 weeks to his Paternity leave with an Adjustment that also makes its Window close later, if need be (s.8).",
  ],
};
