import type { CountryTemplate } from "../template.ts";

/** The day each source here was opened. */
const checked = "2026-12-28";

/** Bosnia and Herzegovina’s statutory minimum. */
export const bosniaAndHerzegovina: CountryTemplate = {
  country: "BA",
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
          wholeFirstYear: true,
          accrual: "upfront",
          waitingPeriod: "none",
          carryOver: {
            tiers: [{ cap: "unlimited", expiryMonths: 6 }],
            deficitCarries: false,
            protectedBy: [],
          },
          schedulingRules: [
            {
              kind: "requirement",
              id: "twelve-days",
              length: { amount: 12, unit: "days" },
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
          allowance: 366,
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
          allowance: 7,
          allowanceForSeveral: null,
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
      "A new Worker has the whole year’s leave after 6 months’ work, and one day a month before that. Here they have it from the start.",
    sickness:
      "Recorded and not counted. No limit on the days off was confirmed.",
    maternity:
      "A year without a break, from 28 days before the due date on a doctor’s word.",
    paternity:
      "Paid leave when his wife gives birth. The law names no last date: here it’s 6 months.",
    bereavement:
      "For a partner, child, parent, step-parent, grandparent, brother, sister or another member of the household.",
  },
  sources: [
    {
      url: "https://www.paragraf.ba/propisi/fbih/zakon-o-radu.html",
      what: "Labour Law of the Federation of Bosnia and Herzegovina: arts 47 to 53 and 62",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.paragraf.ba/propisi/republika-srpska/zakon-o-radu.html",
      what: "Labour Law of Republika Srpska: art 80 and maternity",
      kind: "statute",
      checked,
    },
    {
      url: "https://unija.com/bs/pravo-na-godisnji-odmor-po-entitetima/",
      what: "Annual leave by entity, Brčko too",
      kind: "secondary",
      checked,
    },
    {
      url: "https://www.paragraf.ba/dnevne-vijesti/08092026/08092026-vijest2.html",
      what: "The draft Federation law, not in force in September 2026",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    "This is the Federation’s law. Republika Srpska and Brčko have their own: give Workers there a Policy of their own. In Republika Srpska maternity leave is 18 months for twins and for a third child.",
    "The 7 paid days are for the whole year, for a wedding, a birth, a relative’s death and a serious illness together. Here each event has its own 7, which is more generous.",
    "The father may take the mother’s leave after its first 42 days, if they agree.",
    "Leave not started in the year is lost: the days to 30 June are only for someone who took a first part of 12 days. Here all of it carries over.",
    "The law gives the year’s Annual leave whole. Time cuts it to a share for someone who leaves part-way through a Leave year.",
  ],
  forEachWorker: [
    "Is under 18: add 4 days of Annual leave each Leave year with an Adjustment.",
    "Joins after 1 July: they have the whole year’s leave from the start. Take off what you don’t want to give beyond a day a month with an Adjustment.",
    "Takes over part of the mother’s leave: add those days, as Working days, to their Paternity leave with an Adjustment that also makes its Window close later.",
    "Cares for a relative who is seriously ill: the same 7 days a year cover it. Record it under a Type of its own.",
    "Leaves part-way through a Leave year: give them the whole of that year’s Annual leave, not a share, with an Adjustment.",
  ],
};
