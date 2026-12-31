import { cutToAnotherWeek } from "../part-timers.ts";
import type { CountryTemplate } from "../template.ts";

const checked = "2026-12-28";

export const croatia: CountryTemplate = {
  country: "HR",
  version: 2,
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
          wholeFirstYear: true,
          accrual: "upfront",
          waitingPeriod: "none",
          carryOver: {
            tiers: [{ cap: "unlimited", expiryMonths: 6 }],
            deficitCarries: false,
            protectedBy: [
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
        counting: { per: "none", unit: "days" },
      },
      maternity: {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "arrival",
          unit: "calendarDays",
          allowance: null,
          allowanceForSeveral: null,
          window: { opensWeeksBefore: 7, closes: { count: 6, unit: "months" } },
          mostBlocks: null,
        },
      },
      paternity: {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "arrival",
          unit: "days",
          allowance: 20,
          allowanceForSeveral: 30,
          window: { opensWeeksBefore: 0, closes: { count: 6, unit: "months" } },
          mostBlocks: 1,
        },
      },
      bereavement: {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "occasion",
          unit: "days",
          proRate: false,
          gives: { allowance: 7, deadline: null, mostBlocks: null },
        },
      },
      marriage: {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "occasion",
          unit: "days",
          proRate: false,
          gives: { allowance: 7, deadline: null, mostBlocks: null },
        },
      },
    },
  },
  about: {
    annual:
      "4 weeks. A new Worker has all of it after 6 months without a break. Here they have it from the start.",
    sickness:
      "Recorded and not counted. No limit on the days off was confirmed.",
    maternity:
      "From 28 days before the due date, 45 on a doctor’s word, until the child is 6 months old. There’s no figure: the Window is the limit.",
    paternity: "In one go, before the child is 6 months old.",
    bereavement: "For a close relative.",
  },
  sources: [
    {
      url: "https://www.zakon.hr/z/307/Zakon-o-radu",
      what: "Labour Act, consolidated: arts 77 to 87",
      kind: "statute",
      checked: "2026-12-31",
    },
    {
      url: "https://www.zakon.hr/z/214/Zakon-o-rodiljnim-i-roditeljskim-potporama",
      what: "Maternity and Parental Benefits Act: arts 12 to 16",
      kind: "statute",
      checked,
    },
    {
      url: "https://dnevnik.hr/vijesti/hrvatska/mijenjaju-se-pravila-za-godisnji-odmor---1011871.html",
      what: "The draft on carrying leave over, not in force",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    "The 7 paid days are for the whole year, for a wedding, a birth, a death and a serious illness together. Here a wedding and a death each have their own 7, which is more generous.",
    "Leave missed for maternity, paternity or parental leave may be taken until the end of the year of return. Time keeps the days those Types covered with no last date.",
    "Parental leave after the first 6 months isn’t in this Policy. Give it a Type of its own.",
  ],
  forEachWorker: [
    `Is under 18, or works where harm can’t be prevented: add 5 days of Annual leave with a Yearly addition. For someone under 18, its last Leave year is the one in which they turn 18. ${cutToAnotherWeek}`,
    "Joins after 1 July: the law gives a twelfth for each month. Take off the rest with an Adjustment if you don’t want to give it.",
    "Leaves part-way through the year: Time gives their share to the half day. Make up what the law rounds to a whole day with an Adjustment.",
    "Has a premature baby: make their Maternity leave Window close later, by the days the baby was early, with an Adjustment.",
    "Has a wife who gives birth, or a relative who is seriously ill: the same 7 paid days a year cover it. Record it under a Type of its own.",
  ],
};
