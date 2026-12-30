import type { CountryTemplate } from "../template.ts";

const checked = "2026-12-28";

/** Australia’s statutory minimum, by the National Employment Standards. */
export const australia: CountryTemplate = {
  country: "AU",
  version: 2,
  lawAsOf: "2027-01-01",
  grade: "fits",
  setup: {
    leaveYear: { day: 1, month: 7 },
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
            tiers: [{ cap: "unlimited", expiryMonths: null }],
            deficitCarries: true,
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
          allowance: 10,
          proRate: true,
          scalesUp: true,
          accrual: "monthly",
          waitingPeriod: "none",
          carryOver: {
            tiers: [{ cap: "unlimited", expiryMonths: null }],
            deficitCarries: true,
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
          allowance: 366,
          allowanceForSeveral: null,
          window: {
            opensWeeksBefore: 6,
            closes: { count: 24, unit: "months" },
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
          allowance: 366,
          allowanceForSeveral: null,
          window: {
            opensWeeksBefore: 0,
            closes: { count: 24, unit: "months" },
          },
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
          gives: { allowance: 2, deadline: null, mostBlocks: null },
        },
      },
      marriage: "none",
    },
  },
  about: {
    annual: "4 of the Worker’s own weeks a year, which build up without limit.",
    sickness:
      "Personal/carer’s leave: one amount for the Worker’s own illness and for caring for their family or household. Don’t add a second Type for caring.",
    maternity:
      "12 months’ unpaid parental leave, from 6 weeks before the due date to 24 months after the birth. Up to 130 days of it may be taken as single days.",
    paternity:
      "Each parent has 12 months of their own. It’s for any parent who isn’t giving birth.",
    bereavement:
      "Compassionate leave: for a death or a life-threatening illness or injury in the family or household, a stillbirth or a miscarriage.",
  },
  sources: [
    {
      url: "https://www.legislation.gov.au/C2009A00028/2026-03-28/2026-03-28/text/original/pdf/1",
      what: "Fair Work Act 2009, compilation 70: ss 70 to 76, 86 to 98 and 102 to 106",
      kind: "statute",
      checked,
    },
    {
      url: "https://legislation.gov.au/F2024L00735/asmade/2024-06-21/text/original/pdf",
      what: "The regulations that allow 130 flexible days for births from 1 July 2026",
      kind: "statute",
      checked,
    },
  ],
  cannotHold: [
    "Leave builds up day by day. Time adds it at each month’s end, so within a month it can show up to 1.67 days of Annual leave and 0.84 of Sickness fewer.",
    "Parental leave starts after 12 months’ service, and a parent may ask for 12 months more. Time does neither.",
    "Unpaid leave isn’t service, so no leave builds up in it. Here it does.",
    "Long service leave is set by each State. It isn’t in this Policy.",
    "A few private employers in Western Australia may follow State law instead. That wasn’t checked.",
  ],
  forEachWorker: [
    "Is a shiftworker, as their award, agreement or s 87(3) says: add 5 days of Annual leave with a Yearly addition. Time makes them 6 on a six-day week, and cuts them for part-timers as it does the Allowance. Where that leaves fewer than 5, make up the rest with an Adjustment each Leave year.",
    "Is a casual: they have no paid Annual leave or Sickness. Take both off with an Adjustment. Their compassionate leave is unpaid.",
    "Works shifts of different lengths: check their Sickness against 1/26 of their ordinary hours in a year, and make up the rest with an Adjustment.",
  ],
};
