import { cutForPartTimers } from "../part-timers.ts";
import type { CountryTemplate } from "../template.ts";

const checked = "2026-12-28";

export const hungary: CountryTemplate = {
  country: "HU",
  version: 3,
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
          allowance: 30,
          proRate: true,
          scalesUp: true,
          wholeFirstYear: false,
          accrual: "upfront",
          waitingPeriod: "none",
          carryOver: {
            tiers: [{ cap: "unlimited", expiryMonths: 12 }],
            deficitCarries: false,
            protectedBy: [
              { typeId: "sickness", expiryMonths: null },
              { typeId: "maternity", expiryMonths: null },
              { typeId: "paternity", expiryMonths: null },
            ],
          },
          schedulingRules: [
            {
              kind: "requirement",
              id: "two-weeks",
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
          allowance: 15,
          proRate: false,
          wholeFirstYear: false,
          wholeLastYearFrom: "first",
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
          unit: "weeks",
          allowance: 24,
          allowanceForSeveral: null,
          window: { opensWeeksBefore: 4, closes: { count: 1, unit: "years" } },
          mostBlocks: null,
        },
      },
      paternity: {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "arrival",
          unit: "days",
          allowance: 10,
          allowanceForSeveral: null,
          window: { opensWeeksBefore: 0, closes: { count: 5, unit: "months" } },
          mostBlocks: 2,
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
    annual:
      "20 days, and 1 to 10 more by age from 25 to 45. Time can’t count by age, so everyone has the 30 of a Worker of 45: more than the law asks for anyone younger.",
    sickness:
      "15 days a calendar year, a joiner’s in proportion. An accident at work and a pregnancy at risk aren’t in the 15. Days past them are shown and never refused.",
    maternity:
      "Up to 4 weeks before the due date. The Window stays open for a year, for a premature baby in hospital.",
    paternity:
      "By the end of the fourth month after the birth, in two parts at most.",
    bereavement: "For a relative.",
  },
  sources: [
    {
      url: "https://net.jogtar.hu/jogszabaly?docid=a1200001.tv",
      what: "Labour Code (Act I of 2012): ss 55, 115 to 128",
      kind: "statute",
      checked,
    },
  ],
  cannotHold: [
    "Extra days by age: 1 at 25, 2 at 28, 3 at 31, 4 at 33, 5 at 35, 6 at 37, 7 at 39, 8 at 41, 9 at 43 and 10 at 45. Here everyone has 10.",
    "Extra days for children under 16: 2 for one, 4 for two and 7 for three or more, with 2 more for each disabled child. They need a Yearly addition for each period the amount stays the same.",
    "A Worker under 18 has 25 days by law. The 30 here cover them.",
    "The law wants leave given within its year, with exceptions. Here what’s left lasts a year more.",
    "7 days a year are at the Worker’s own choice, with 15 days’ notice.",
    "Parental leave of 44 days, until the child is 3, isn’t in this Policy. Give it a Type of its own.",
  ],
  forEachWorker: [
    `Has children under 16: add 2 days of Annual leave for one child, 4 for two or 7 for three or more, with a Yearly addition. The amount isn’t for each child, so make one for each period it stays the same: a child counts up to the Leave year in which they turn 16. Make another of 2 days for each disabled child, up to the same year. ${cutForPartTimers}`,
    `Has a disability, or works underground or with radiation: add 5 days of Annual leave with a Yearly addition. ${cutForPartTimers}`,
    "Joins or leaves part-way through the year: Time gives their share of Annual leave, and a joiner’s of Sickness, to the half day. Make up what the law rounds to a whole day with an Adjustment.",
  ],
};
