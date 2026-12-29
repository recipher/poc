import type { CountryTemplate } from "../template.ts";

/** The day each source here was opened. */
const checked = "2026-12-28";

/**
 * Chile's extra days (art. 68): one more for every three years after the
 * tenth, with no most, to the last a Step may be at.
 */
const extraDays = Array.from({ length: 13 }, (_, index) => ({
  months: (13 + index * 3) * 12,
  allowance: 16 + index,
}));

/** Chile's statutory minimum. */
export const chile: CountryTemplate = {
  country: "CL",
  version: 1,
  lawAsOf: "2027-01-01",
  grade: "fits",
  setup: {
    leaveYear: { from: "startDate", months: 0 },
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
          steps: { countFrom: "reachedIn", list: extraDays },
          proRate: true,
          wholeFirstYear: false,
          accrual: "upfront",
          waitingPeriod: {
            length: 12,
            unit: "months",
            variant: "nothingUntilEnd",
          },
          carryOver: {
            tiers: [{ cap: "unlimited", expiryMonths: 12 }],
            deficitCarries: false,
            protectedBy: [],
          },
          schedulingRules: [
            {
              kind: "requirement",
              id: "ten-days",
              length: { amount: 10, unit: "days" },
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
          allowance: 30,
          allowanceForSeveral: 31,
          window: { opensWeeksBefore: 6, closes: { count: 30, unit: "weeks" } },
          mostBlocks: null,
        },
      },
      paternity: {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "arrival",
          unit: "days",
          allowance: 5,
          allowanceForSeveral: null,
          window: { opensWeeksBefore: 0, closes: { count: 1, unit: "months" } },
          mostBlocks: null,
        },
      },
      bereavement: {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "occasion",
          unit: "calendarDays",
          proRate: false,
          gives: {
            cases: [
              {
                name: "Death of a child",
                allowance: 10,
                deadline: null,
                mostBlocks: 1,
              },
              {
                name: "Death of a spouse or civil partner",
                allowance: 7,
                deadline: null,
                mostBlocks: 1,
              },
              {
                name: "Loss of an unborn child",
                allowance: 11,
                deadline: null,
                mostBlocks: 1,
              },
              {
                name: "Death of a parent, brother or sister",
                allowance: 6,
                deadline: null,
                mostBlocks: 1,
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
          gives: { allowance: 5, deadline: null, mostBlocks: 1 },
        },
      },
    },
  },
  about: {
    sickness:
      "Recorded and not counted: it lasts as long as the medical licence does.",
    maternity:
      "6 weeks before the birth, 12 after it and 12 of parental leave, with one more week for twins.",
    bereavement:
      "The law gives 7 and 4 working days, Monday to Saturday, for an unborn child and for a parent, brother or sister. They’re 11 and 6 calendar days here, as a Type has one Unit: enough for the Sundays and a public holiday or two.",
    marriage: "For a civil union too, from the day itself or next to it.",
  },
  sources: [
    {
      url: "https://www.dt.gob.cl/legislacion/1624/articles-95516_recurso_1.pdf",
      what: "Código del Trabajo, Dirección del Trabajo’s edition of November 2026: arts. 25 bis, 66 to 70, 195 to 197 bis and 207 bis",
      kind: "statute",
      checked,
    },
    {
      url: "https://dt.gob.cl/portal/1628/w3-article-94885.html",
      what: "Dirección del Trabajo: a parent’s, brother’s or sister’s death, its 4 days counted Monday to Saturday",
      kind: "official",
      checked,
    },
    {
      url: "https://dt.gob.cl/portal/1628/w3-article-94883.html",
      what: "Dirección del Trabajo: the death of a child, born or not",
      kind: "official",
      checked,
    },
  ],
  cannotHold: [
    "Annual leave is 20 days, not 15, in Magallanes, Aysén and the province of Palena.",
    "Saturday never uses annual leave, even for someone who works it. Time charges them for one.",
    "Up to 6 weeks of the mother’s parental leave may pass to the father. She may also take it at half time, for 18 weeks instead of 12.",
    "Unused annual leave builds up only by agreement. Here it always carries over for a year.",
    "A year’s Annual leave is earned in the year before it. Time still cuts it to a share for someone who leaves part-way through the year they take it in.",
  ],
  forEachWorker: [
    "Drives lorries between cities on a 180-hour month: add 6 days of Annual leave each Leave year with an Adjustment.",
    "Works in Magallanes, Aysén or Palena: add 5 days of Annual leave each Leave year with an Adjustment.",
    "Worked for other employers before: set their Service date earlier by those years, up to 10, so their extra days come sooner.",
    "Works Saturdays: add 3 days of Annual leave each Leave year with an Adjustment, and one more for every 5 extra days or part of them.",
    "Has their baby after the due date: add the days it was late, in whole weeks, to their Maternity leave with an Adjustment.",
    "Has a baby born before week 33 or under 1,500 g: add 6 weeks to their Maternity leave with an Adjustment. For triplets or more, add a week for each child after the second.",
    "Takes over part of the mother’s parental leave: add those weeks’ Working days to their Paternity leave with an Adjustment that also makes its Window close later.",
    "Is bereaved over several public holidays: count 7 or 4 days Monday to Saturday from the death, without the holidays, and add what’s missing with an Adjustment.",
    "Leaves part-way through a Leave year, after their first 12 months: give them the whole of that year’s Annual leave, not a share, with an Adjustment.",
  ],
};
