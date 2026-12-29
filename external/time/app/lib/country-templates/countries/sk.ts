import type { CountryTemplate } from "../template.ts";

/** The day each source here was opened. */
const checked = "2026-12-28";

/** Slovakia’s statutory minimum. */
export const slovakia: CountryTemplate = {
  country: "SK",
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
          allowance: 25,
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
        counting: { per: "none", unit: "days" },
      },
      maternity: {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "arrival",
          unit: "weeks",
          allowance: 34,
          allowanceForSeveral: 43,
          window: { opensWeeksBefore: 8, closes: { count: 43, unit: "weeks" } },
          mostBlocks: null,
        },
      },
      paternity: {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "arrival",
          unit: "weeks",
          allowance: 28,
          allowanceForSeveral: 37,
          window: { opensWeeksBefore: 0, closes: { count: 3, unit: "years" } },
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
          gives: {
            cases: [
              {
                name: "Death of a spouse or child",
                allowance: 3,
                deadline: null,
                mostBlocks: null,
              },
              {
                name: "Death of a parent, brother, sister or the spouse’s, or a sibling’s spouse",
                allowance: 2,
                deadline: null,
                mostBlocks: null,
              },
              {
                name: "Death of a grandparent, grandchild or another member of the household",
                allowance: 2,
                deadline: null,
                mostBlocks: null,
              },
            ],
          },
        },
      },
      marriage: {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "occasion",
          unit: "days",
          proRate: false,
          gives: { allowance: 1, deadline: null, mostBlocks: null },
        },
      },
    },
  },
  about: {
    annual:
      "4 weeks, and 5 from the year a Worker turns 33 or while they care for a child. Time can’t count by age, so everyone has 5: more than the law asks for the others.",
    sickness:
      "Recorded and not counted. No limit on the days off was confirmed.",
    maternity: "From 6 to 8 weeks before the due date.",
    paternity:
      "28 weeks for the father, from the birth. The state pays for only some of them.",
    bereavement:
      "The first Case is 2 days and 1 for the funeral. The others are 1 for the funeral and 1 to arrange it.",
    marriage:
      "The Worker’s own wedding, paid. A child’s or parent’s is unpaid time off with no figure.",
  },
  sources: [
    {
      url: "https://static.slov-lex.sk/static/SK/ZZ/2001/311/20261202.html",
      what: "Labour Code, in force from 2 December 2026: ss 100 to 116, 141 and 166 to 168",
      kind: "statute",
      checked,
    },
  ],
  cannotHold: [
    "The fifth week goes by age and children. Here everyone has it.",
    "The full right asks for 60 days’ work in the year. Here it’s given at the start of the year.",
    "Leave missed for sickness, maternity, paternity or parental leave is given once that ends. Time keeps the days those Types covered with no last date.",
    "Parental leave, until the child is 3, isn’t in this Policy. Give it a Type of its own.",
  ],
  forEachWorker: [
    "Is a single parent: add 3 weeks to their Maternity or Paternity leave with an Adjustment, if they have one baby.",
    "Teaches, or does work the law gives longer or extra leave for: add what’s missing each Leave year with an Adjustment.",
    "Goes to a child’s or parent’s wedding: add the day with an Adjustment.",
    "Has a baby who stays in hospital and goes back to work: make the Maternity leave Window close later, until the child is 3 at most, with an Adjustment.",
    "Misses Annual leave because of parental leave: make up what lapses with an Adjustment.",
  ],
};
