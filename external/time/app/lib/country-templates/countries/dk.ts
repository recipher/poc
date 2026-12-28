import type { CountryTemplate } from "../template.ts";

/** The day each source here was opened. */
const checked = "2026-12-28";

/**
 * Leave blocked by sickness or parental leave moves to the next taking
 * period, which ends on 31 December, 16 months after the Leave year.
 */
const nextTakingPeriod = 16;

/** Denmark's statutory minimum. */
export const denmark: CountryTemplate = {
  country: "DK",
  version: 1,
  lawAsOf: "2027-01-01",
  grade: "fits",
  setup: {
    leaveYear: { day: 1, month: 9 },
    holidays: { kind: "fixed" },
    timesheet: null,
    entries: {
      annual: {
        approval: true,
        backdating: "none",
        counting: {
          per: "leaveYear",
          unit: "days",
          allowance: 25,
          proRate: true,
          accrual: "monthly",
          waitingPeriod: "none",
          carryOver: {
            tiers: [{ cap: "unlimited", expiryMonths: 4 }],
            deficitCarries: false,
            protectedBy: [
              { typeId: "sickness", expiryMonths: nextTakingPeriod },
              { typeId: "maternity", expiryMonths: nextTakingPeriod },
              { typeId: "paternity", expiryMonths: nextTakingPeriod },
            ],
          },
          schedulingRules: [
            {
              kind: "requirement",
              id: "main-holiday",
              length: { amount: 3, unit: "weeks" },
              season: {
                from: { day: 1, month: 5 },
                to: { day: 30, month: 9 },
              },
            },
            {
              kind: "total",
              id: "four-weeks",
              length: { amount: 4, unit: "weeks" },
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
          unit: "weeks",
          allowance: 14,
          allowanceForSeveral: null,
          window: { opensWeeksBefore: 4, closes: { count: 10, unit: "weeks" } },
          mostBlocks: 1,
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
          window: { opensWeeksBefore: 0, closes: { count: 10, unit: "weeks" } },
          mostBlocks: 1,
        },
      },
      bereavement: {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "occasion",
          unit: "weeks",
          proRate: false,
          gives: {
            cases: [
              {
                name: "Death of a child under 18, or a stillbirth",
                allowance: 26,
                deadline: null,
                mostBlocks: null,
              },
              {
                name: "Death of the other parent of a child under 18",
                allowance: 12,
                deadline: null,
                mostBlocks: null,
              },
            ],
          },
        },
      },
      marriage: "none",
    },
  },
  about: {
    annual:
      "2.08 days a month from 1 September, to take by 31 December of the next year.",
    sickness: "Recorded and not counted: the law sets no limit on the days.",
    maternity: "4 weeks before the due date and 10 after the birth.",
    paternity: "For the other mother too.",
    bereavement:
      "The law gives leave only for these two deaths, the second for one on 1 January 2027 or later.",
  },
  sources: [
    {
      url: "https://www.retsinformation.dk/eli/lta/2024/152/pdf",
      what: "Ferieloven (LBK 152 of 20 February 2024): §§ 4 to 9, 12, 21 and 22",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.retsinformation.dk/eli/lta/2026/206/pdf",
      what: "Barselsloven (LBK 206 of 22 January 2026): §§ 6 to 14 a",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.borger.dk/familie-og-boern/barsel-oversigt/sorgorlov/sorgorlov-ved-anden-foraelders-doed",
      what: "Borger.dk: 12 weeks for a surviving parent from 1 January 2027. The amending act itself wasn’t found",
      kind: "official",
      checked,
    },
  ],
  cannotHold: [
    "Each parent’s 32 weeks of parental leave after the first 10, or 13 weeks more for twins, isn’t in this Policy. Give it a Type of its own.",
    "The mother may pass up to 8 of her weeks after the birth to the other parent.",
    "Bereavement leave runs from the death without a break. Time gives the weeks and doesn’t end them on a date.",
    "The fifth week of annual leave may move on a year by written agreement.",
  ],
  forEachWorker: [
    "Works more than five days a week: add 5 days of Annual leave each Leave year with an Adjustment for each day over five.",
    "Takes parental leave: record it under a Type of its own, 32 weeks for each parent.",
    "Has their baby after the due date: add the days it was late, in whole weeks, to their Maternity leave with an Adjustment.",
    "Has a baby who stays in hospital: add the stay, in whole weeks, to their Maternity leave with an Adjustment that also makes its Window close later.",
    "Was ill or on parental leave when they would have taken Annual leave between 1 September and 31 December, or on a Type that isn’t in this Policy: make up what lapses, up to 4 weeks, with an Adjustment.",
    "Agrees to move their fifth week: add it to the next Leave year with an Adjustment.",
  ],
};
