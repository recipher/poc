import { cutByDaysWorked, cutForPartTimers } from "../part-timers.ts";
import type { CountryTemplate } from "../template.ts";

const checked = "2026-12-28";

/** India’s statutory minimum, nationally. Most states give more. */
export const india: CountryTemplate = {
  country: "IN",
  version: 2,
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
          allowance: 15,
          proRate: true,
          accrual: "monthly",
          waitingPeriod: "none",
          carryOver: {
            tiers: [{ cap: 30, expiryMonths: null }],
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
          window: { opensWeeksBefore: 8, closes: { count: 26, unit: "weeks" } },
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
      "A day for every 20 worked in the calendar year. 15 is the most a six-day week gives.",
    sickness:
      "Recorded and not counted: there are no national days. State laws set them.",
    maternity: "26 weeks, at most 8 of them before the birth.",
  },
  sources: [
    {
      url: "https://dgfasli.gov.in/public/Admin/Cms/AllPdf/OSH_Gazette.pdf",
      what: "Occupational Safety, Health and Working Conditions Code 2020: s.32",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.taxmann.com/post/blog/govt-notifies-enforcement-of-occupational-safety-health-working-conditions-code",
      what: "That Code in force from 21 November 2025",
      kind: "secondary",
      checked,
    },
    {
      url: "https://www.taxmann.com/post/blog/analysis-maternity-benefit-under-code-on-social-security/",
      what: "Maternity leave under the Code on Social Security 2020: 26 weeks, or 12",
      kind: "secondary",
      checked,
    },
    {
      url: "https://www.khaitanco.com/sites/default/files/2026-05/ERGO-central-rules-under-labour-codes-notified.pdf",
      what: "Central rules, for centrally regulated employers only",
      kind: "secondary",
      checked,
    },
    {
      url: "https://updates.complianceage.com/leave-policy-under-shops-act/",
      what: "Leave under each state’s Shops and Establishments Act",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    "Annual leave is earned by days worked, by those who work 180 days in the year. Everyone has a flat 15 here, and nobody waits.",
    "Most offices and shops come under their state’s Shops and Establishments Act, which often gives more annual leave, and casual and sick leave too. Set those in Region Policies.",
    "A mother with two or more surviving children, or who adopts, is owed 12 weeks. Time gives her 26 too.",
    "That the Occupational Safety, Health and Working Conditions Code, which gives annual leave, has been in force since 21 November 2025 was read only in commentary: the gazette’s notice couldn’t be opened.",
    "The Code on Social Security was read only in commentary. Leave after an operation or a miscarriage wasn’t checked, so it isn’t here.",
  ],
  forEachWorker: [
    `Is under 18, or works underground in a mine: a day comes for every 15 worked, so add 5 days of Annual leave with a Yearly addition. For someone under 18, its last Leave year is the one in which they turn 18. ${cutByDaysWorked}`,
    "Has Annual leave refused with over 30 days unused: add what the cap cuts off with an Adjustment, as refused leave carries over without limit.",
    `Works in a state that gives more, with no Region Policy for it yet: add the difference with a Yearly addition, or with an Adjustment for an Arrival or an Occasion. ${cutForPartTimers}`,
  ],
};
