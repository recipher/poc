import { cutForPartTimers, cutToAnotherWeek } from "../part-timers.ts";
import type { CountryTemplate } from "../template.ts";

const checked = "2026-12-28";

export const germany: CountryTemplate = {
  country: "DE",
  version: 3,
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
          wholeLastYearFrom: "first",
          accrual: "upfront",
          waitingPeriod: {
            length: 6,
            unit: "months",
            variant: "creditedAtEnd",
          },
          carryOver: {
            tiers: [{ cap: "unlimited", expiryMonths: 3 }],
            deficitCarries: false,
            protectedBy: [
              { typeId: "sickness", expiryMonths: 15 },
              { typeId: "maternity", expiryMonths: 24 },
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
        counting: { per: "none", unit: "days" },
      },
      maternity: {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "arrival",
          unit: "weeks",
          allowance: 14,
          allowanceForSeveral: 18,
          window: { opensWeeksBefore: 6, closes: { count: 6, unit: "months" } },
          mostBlocks: null,
        },
      },
      paternity: "none",
      bereavement: {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "occasion",
          unit: "days",
          proRate: false,
          gives: { allowance: null, deadline: null, mostBlocks: null },
        },
      },
      marriage: {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "occasion",
          unit: "days",
          proRate: false,
          gives: { allowance: null, deadline: null, mostBlocks: null },
        },
      },
    },
  },
  about: {
    annual:
      "24 Werktage, Monday to Saturday, which is 20 days in a five-day week. The whole of it is due after 6 months.",
    sickness: "Recorded and not counted: the law limits the pay, not the days.",
    maternity:
      "6 weeks before the due date and 8 after the birth, or 12 after with two or more babies.",
    paternity: "Fathers take parental leave (Elternzeit).",
    bereavement:
      "The law gives a “relatively insignificant time” without a figure, and a contract may rule it out. Agreements set the days.",
    marriage: "As for a death: no figure in the law.",
  },
  sources: [
    {
      url: "https://www.gesetze-im-internet.de/burlg/BJNR000020963.html",
      what: "Bundesurlaubsgesetz: §§ 3 to 7",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.ihk-muenchen.de/ratgeber/recht/arbeitsrecht/bestehende-arbeitsverhaeltnisse-kuendigung-sozialversicherung/gesetzlicher-urlaubsanspruch/",
      what: "20 days in a five-day week, and more for a severe disability",
      kind: "official",
      checked,
    },
    {
      url: "https://www.gesetze-im-internet.de/muschg_2018/__3.html",
      what: "Mutterschutzgesetz § 3: the protection periods",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.gesetze-im-internet.de/muschg_2018/__24.html",
      what: "Mutterschutzgesetz § 24: annual leave left before them",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.gesetze-im-internet.de/bgb/__616.html",
      what: "Civil Code § 616: a short time off for a personal reason",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.bundesarbeitsgericht.de/presse/verfall-von-urlaubsanspruechen/",
      what: "Leave lapses only once the employer has warned the Worker",
      kind: "official",
      checked,
    },
  ],
  cannotHold: [
    "Leave lapses only if the employer told the Worker in time that it would. Time doesn’t send that notice.",
    "Parental leave of up to 3 years a child isn’t in this Policy. Give it a Type of its own.",
    "Someone who starts on 1 July or later is due a twelfth for each full month in their first year. Here they have the whole year’s.",
    "Most Länder give educational leave. It isn’t in this Policy.",
    "Someone who leaves before 1 July is due only a twelfth of the year’s Annual leave for each full month. Here they have the whole year’s, once they’ve 6 months’ service.",
  ],
  forEachWorker: [
    "Starts on 1 July or later: you may take their first year’s Annual leave down to a twelfth for each full month with an Adjustment. If they ask, add what’s left of it to the whole of the next year.",
    "Leaves before 1 July, after 6 months’ service: you may take that year’s Annual leave down to a twelfth for each full month with an Adjustment.",
    `Has a severe disability: add 5 days of Annual leave with a Yearly addition. ${cutToAnotherWeek}`,
    `Is under 18: check the longer leave the law on young workers gives, and add the difference for a full-time week with a Yearly addition, or one for each amount if it changes with age. The last Leave year is the one in which they turn 18. ${cutForPartTimers}`,
    "Wasn’t warned before their leave lapsed: give it back with an Adjustment.",
    "Has a premature baby, or one with a disability: add 4 weeks to their Maternity leave with an Adjustment.",
    "Has their baby after the due date: add the days it was late, in whole weeks, to their Maternity leave with an Adjustment.",
    "Has a miscarriage after the 12th week: record the 2, 6 or 8 weeks’ protection as Maternity leave.",
    "Takes parental leave: make up the Annual leave they had left before it with an Adjustment.",
  ],
};
