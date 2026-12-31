import { cutToAnotherWeek } from "../part-timers.ts";
import type { CountryTemplate } from "../template.ts";

const checked = "2026-12-28";

export const switzerland: CountryTemplate = {
  country: "CH",
  version: 2,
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
          allowance: 20,
          proRate: true,
          scalesUp: true,
          wholeFirstYear: false,
          accrual: "upfront",
          waitingPeriod: "none",
          carryOver: {
            tiers: [{ cap: "unlimited", expiryMonths: 60 }],
            deficitCarries: false,
            protectedBy: [],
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
          allowanceForSeveral: null,
          window: { opensWeeksBefore: 0, closes: { count: 1, unit: "years" } },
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
    annual: "4 weeks each year of service.",
    sickness: "Recorded and not counted: the law limits the pay, not the days.",
    maternity: "14 weeks from the birth.",
    paternity:
      "The other parent’s 2 weeks, by the week or the day. For the mother’s wife too.",
    bereavement:
      "The law gives “the usual free hours and days” without a figure. Agreements set the days.",
    marriage: "As for a death: no figure in the law.",
  },
  sources: [
    {
      url: "https://www.fedlex.admin.ch/eli/cc/27/317_321_377/de",
      what: "Code of Obligations, arts 329 to 329j, in the text of 1 January 2026",
      kind: "statute",
      checked: "2026-12-31",
    },
    {
      url: "https://www.ch.ch/fr/travail/famille-et-travail/conge-de-paternite-ou-conge-de-l-autre-parent/",
      what: "The other parent’s leave: 2 weeks within 6 months",
      kind: "official",
      checked,
    },
    {
      url: "https://www.bsv.admin.ch/fr/conges-pour-les-parents",
      what: "Parents’ leave, and 8 weeks more for a newborn in hospital",
      kind: "official",
      checked,
    },
    {
      url: "https://www.axa.ch/en/privatkunden/blog/at-home/law-and-justice/vacation-entitlement-switzerland.html",
      what: "4 weeks are 20 days in a five-day week",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    "Geneva gives mothers more. Its figure wasn’t checked, so it isn’t here: check it and give Geneva a Region Policy.",
    "That unused leave lasts 5 years, and that Holidays don’t use it, is practice. No text was found that says so.",
    "An employer may cut annual leave after a long absence. Here it never happens.",
    "Leave to care for a gravely ill child, and for relatives, isn’t in this Policy. Give each a Type of its own.",
  ],
  forEachWorker: [
    `Is under 20: they’re due 5 weeks, so add 5 days of Annual leave with a Yearly addition. Its last Leave year is the one in which they turn 20. ${cutToAnotherWeek}`,
    "Has a newborn who stays in hospital: add the stay, up to 8 weeks, to their Maternity leave with an Adjustment.",
    "Loses the other parent soon after the birth: add the 2 weeks, or the 14 for the parent who isn’t the mother, that the law gives with an Adjustment.",
    "Works in the canton of Geneva: check the canton’s maternity leave, and add the weeks with an Adjustment.",
  ],
};
