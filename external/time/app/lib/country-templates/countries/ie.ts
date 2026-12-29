import type { CountryTemplate } from "../template.ts";

/** The day each source here was opened. */
const checked = "2026-12-28";

/** Ireland's statutory minimum. */
export const ireland: CountryTemplate = {
  country: "IE",
  version: 1,
  lawAsOf: "2027-01-01",
  grade: "workaround",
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
          wholeFirstYear: false,
          accrual: "upfront",
          waitingPeriod: "none",
          carryOver: {
            tiers: [{ cap: "unlimited", expiryMonths: 6 }],
            deficitCarries: false,
            protectedBy: [
              { typeId: "sickness", expiryMonths: 15 },
              { typeId: "maternity", expiryMonths: 12 },
              { typeId: "paternity", expiryMonths: 12 },
            ],
          },
          schedulingRules: [
            {
              kind: "requirement",
              id: "main-holiday",
              length: { amount: 2, unit: "weeks" },
            },
          ],
        },
      },
      sickness: {
        approval: false,
        backdating: "unlimited",
        counting: {
          per: "leaveYear",
          unit: "days",
          allowance: 5,
          proRate: false,
          wholeFirstYear: true,
          accrual: "upfront",
          waitingPeriod: {
            length: 13,
            unit: "weeks",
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
          allowance: 42,
          allowanceForSeveral: null,
          window: {
            opensWeeksBefore: 16,
            closes: { count: 18, unit: "months" },
          },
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
          window: { opensWeeksBefore: 0, closes: { count: 28, unit: "weeks" } },
          mostBlocks: 1,
        },
      },
      bereavement: "none",
      marriage: "none",
    },
  },
  about: {
    annual:
      "Four working weeks. The two in a row are due after 8 months’ work.",
    sickness:
      "Statutory sick leave: 5 days a calendar year, for part-timers too, once someone has 13 weeks’ service.",
    maternity:
      "26 weeks, then up to 16 unpaid. At least 2 weeks come before the due date.",
    paternity:
      "Starts within 6 months of the birth. For the other mother too, and the same for twins.",
  },
  sources: [
    {
      url: "https://revisedacts.lawreform.ie/eli/1997/act/20/section/19/revised/en/html",
      what: "Organisation of Working Time Act 1997, s 19",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.workplacerelations.ie/en/what_you_should_know/leave/annual-leave/",
      what: "Annual leave, and 15 months after sickness",
      kind: "official",
      checked,
    },
    {
      url: "https://workplacerelations.ie/en/what_you_should_know/leave/sick-leave/",
      what: "Sick leave: 5 days a calendar year, after 13 weeks",
      kind: "official",
      checked,
    },
    {
      url: "https://www.irishstatutebook.ie/eli/2022/act/24/enacted/en/print.html",
      what: "Sick Leave Act 2022, s 5, as enacted at 3 days",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.citizensinformation.ie/en/employment/employment-rights-and-conditions/leave-and-holidays/sick-leave/",
      what: "Sick leave since 1 January 2024, the same for part-timers",
      kind: "official",
      checked,
    },
    {
      url: "https://www.citizensinformation.ie/en/employment/employment-rights-and-conditions/leave-and-holidays/maternity-leave/",
      what: "Maternity leave: 26 and 16 weeks",
      kind: "official",
      checked,
    },
    {
      url: "https://www.citizensinformation.ie/en/employment/employment-rights-and-conditions/leave-and-holidays/paternity-leave/",
      what: "Paternity leave: 2 weeks within 6 months",
      kind: "official",
      checked,
    },
  ],
  cannotHold: [
    "The law’s year for annual leave starts on 1 April, and sick leave’s on 1 January. Time has one Leave year, and here it’s sick leave’s. Ask counsel whether annual leave still meets the law.",
    "Annual leave goes by the hours worked: the four weeks need 1,365 in the year, and otherwise it’s 8% of them. Here it goes by the Working pattern.",
    "Parent’s leave, parental leave and carer’s leave aren’t in this Policy. Give each a Type of its own.",
    "The law gives the year’s Sickness whole. Time cuts it to a share for someone who leaves part-way through a Leave year.",
  ],
  forEachWorker: [
    "Works irregular hours, or fewer than 1,365 a year: check their Annual leave against 8% of their hours, 4 weeks at most, and add the rest with an Adjustment.",
    "Has a premature baby: add the weeks between the birth and the day their leave was to start, with an Adjustment.",
    "Puts off their maternity leave while they or the baby are in hospital: make its Window close later with an Adjustment.",
    "Leaves part-way through a Leave year: give them the whole of that year’s Sickness, not a share, with an Adjustment.",
  ],
};
