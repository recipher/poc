import type { CountryTemplate } from "../template.ts";

/** The day each source here was opened. */
const checked = "2026-12-28";

/** Czechia’s statutory minimum. */
export const czechia: CountryTemplate = {
  country: "CZ",
  version: 1,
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
          allowance: 28,
          allowanceForSeveral: 37,
          window: { opensWeeksBefore: 8, closes: { count: 37, unit: "weeks" } },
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
          window: { opensWeeksBefore: 0, closes: { count: 8, unit: "weeks" } },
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
          gives: {
            cases: [
              {
                name: "Death of a spouse, partner or child",
                allowance: 8,
                deadline: null,
                mostBlocks: null,
              },
              {
                name: "Death of a parent, brother, sister, grandparent or grandchild",
                allowance: 7,
                deadline: null,
                mostBlocks: null,
              },
              {
                name: "Death of an in-law or another member of the household",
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
          gives: {
            cases: [
              {
                name: "The Worker’s own wedding",
                allowance: 2,
                deadline: null,
                mostBlocks: null,
              },
              {
                name: "A child’s or parent’s wedding",
                allowance: 1,
                deadline: null,
                mostBlocks: null,
              },
            ],
          },
        },
      },
    },
  },
  about: {
    annual: "4 weeks. The law asks for 4 weeks’ work first.",
    sickness:
      "Recorded and not counted: the 380 days of sickness benefit are insurance, not a limit on the days off.",
    maternity: "From 6 to 8 weeks before the due date.",
    paternity: "Started within 6 weeks of the birth.",
    bereavement:
      "For a spouse, partner or child: 2 days, 1 for the funeral and up to 5 more unpaid. For a parent and the others in the second Case: 1 for the funeral, 1 to arrange it and up to 5 more unpaid. For an in-law: 1, and 1 to arrange the funeral.",
    marriage:
      "The first Case is one day for the ceremony, paid, and one more, unpaid. A child’s wedding is paid and a parent’s isn’t.",
  },
  sources: [
    {
      url: "https://www.zakonyprolidi.cz/cs/2006-262",
      what: "Labour Code: ss 195 to 198 and 211 to 223",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.zakonyprolidi.cz/cs/2006-590",
      what: "Government Regulation 590/2006 on personal obstacles to work, as changed from 1 June 2025",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.zakonyprolidi.cz/cs/2006-187",
      what: "Sickness Insurance Act: paternity, s 38a",
      kind: "statute",
      checked,
    },
  ],
  cannotHold: [
    "Leave is earned by weeks worked, and hours of overtime beyond 52 weeks’ worth earn more. Here it’s given at the start of the year.",
    "Leave missed for sickness, maternity or parental leave is given once that ends. Time keeps the days those Types covered with no last date.",
    "Parental leave, until the child is 3, isn’t in this Policy. Give it a Type of its own.",
  ],
  forEachWorker: [
    "Works more than their weekly hours over the whole year: work out the leave the extra hours earn, and add it with an Adjustment.",
    "Has a child who goes into hospital in the first 6 weeks: make the Paternity leave Window close later by those days, with an Adjustment.",
    "Starts Maternity leave less than 6 weeks before the birth, though the birth wasn’t early: the law then gives 22 weeks from the birth, 31 for more than one child. Take off the rest with an Adjustment if you don’t want to give it.",
    "Misses Annual leave because of parental leave: add what lapses with an Adjustment.",
  ],
};
