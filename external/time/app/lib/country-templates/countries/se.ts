import type { CountryTemplate } from "../template.ts";

/** The day each source here was opened. */
const checked = "2026-12-28";

/** Sweden's statutory minimum. */
export const sweden: CountryTemplate = {
  country: "SE",
  version: 1,
  lawAsOf: "2027-01-01",
  grade: "fits",
  setup: {
    leaveYear: { day: 1, month: 4 },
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
          wholeFirstYear: true,
          accrual: "upfront",
          waitingPeriod: "none",
          carryOver: {
            tiers: [{ cap: 5, expiryMonths: 60 }],
            deficitCarries: false,
            protectedBy: [
              { typeId: "sickness", expiryMonths: 60 },
              { typeId: "maternity", expiryMonths: 60 },
              { typeId: "paternity", expiryMonths: 60 },
            ],
          },
          schedulingRules: [
            {
              kind: "requirement",
              id: "main-holiday",
              length: { amount: 4, unit: "weeks" },
              season: { from: { day: 1, month: 6 }, to: { day: 31, month: 8 } },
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
          window: { opensWeeksBefore: 7, closes: { count: 9, unit: "weeks" } },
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
          allowanceForSeveral: 20,
          window: { opensWeeksBefore: 0, closes: { count: 6, unit: "months" } },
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
                name: "Death of a child under 18",
                allowance: 10,
                deadline: { by: "finish", count: 13, unit: "weeks" },
                mostBlocks: null,
              },
              {
                name: "Death of another close relative",
                allowance: null,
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
      "A joiner has all 25 in the year they start, though only those earned the year before are paid.",
    sickness: "Recorded and not counted: the law limits the pay, not the days.",
    maternity:
      "7 weeks before the due date and 7 after the birth, for the mother alone.",
    paternity:
      "10 days for each child, until the 60th day after the baby comes home. For the other mother too.",
    bereavement:
      "For another close relative the law gives time off for urgent family reasons, without a figure.",
  },
  sources: [
    {
      url: "https://www.riksdagen.se/sv/dokument-och-lagar/dokument/svensk-forfattningssamling/semesterlag-1977480_sfs-1977-480/",
      what: "Annual Leave Act: §§ 3 a, 4, 12, 15 and 18",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.riksdagen.se/sv/dokument-och-lagar/dokument/svensk-forfattningssamling/foraldraledighetslag-1995584_sfs-1995-584/",
      what: "Parental Leave Act: §§ 4 and 5",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.riksdagen.se/sv/dokument-och-lagar/dokument/svensk-forfattningssamling/socialforsakringsbalk-2010110_sfs-2010-110/",
      what: "Social Insurance Code, ch. 13 §§ 14, 31 e and 31 f: a birth, and a child’s death",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.riksdagen.se/sv/dokument-och-lagar/dokument/svensk-forfattningssamling/lag-1998209-om-ratt-till-ledighet-av_sfs-1998-209/",
      what: "Act on leave for urgent family reasons",
      kind: "statute",
      checked,
    },
  ],
  cannotHold: [
    "Parental leave until the child is 18 months, and on parental benefit after that, isn’t in this Policy. Give it a Type of its own.",
    "Midsummer, Christmas and New Year’s Eves don’t use annual leave. They only stop counting once they’re Holidays.",
    "Leave for a child’s death ends 90 days after it. Time counts in weeks, so here it’s 13.",
    "Days saved from an earlier year can’t be added to while they’re being taken. Time lets both happen.",
    "The law gives the year’s Annual leave whole. Time cuts it to a share for someone who leaves part-way through a Leave year.",
  ],
  forEachWorker: [
    "Works in Sweden: add Midsummer Eve, Christmas Eve and New Year’s Eve to its Holidays, once for everyone.",
    "Starts after 31 August: they’re due only 5 days that Leave year, so take 20 off with an Adjustment.",
    "Has their baby after the due date: add the days it was late, in whole weeks, to their Maternity leave with an Adjustment.",
    "Has three or more babies at once: add 10 days to their Paternity leave for each child after the second with an Adjustment.",
    "Has a baby who comes home from hospital after 4 months: make their Paternity leave’s Window close later with an Adjustment.",
    "Leaves part-way through a Leave year: give them the whole of that year’s Annual leave, not a share, with an Adjustment.",
  ],
};
