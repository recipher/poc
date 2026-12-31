import { cutToAnotherWeek } from "../part-timers.ts";
import type { CountryTemplate } from "../template.ts";

const checked = "2026-12-28";

export const liechtenstein: CountryTemplate = {
  country: "LI",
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
            tiers: [{ cap: "unlimited", expiryMonths: 12 }],
            deficitCarries: false,
            protectedBy: [
              { typeId: "sickness", expiryMonths: 24 },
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
          allowance: 20,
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
          window: { opensWeeksBefore: 0, closes: { count: 8, unit: "months" } },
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
    annual: "4 weeks each year of service, to take by the end of the next one.",
    sickness: "Recorded and not counted: the law limits the pay, not the days.",
    maternity: "Up to 4 weeks may come before the birth.",
    paternity:
      "2 weeks in a row, given as 10 Working days so that a Holiday in them doesn’t use one. For the other mother too, and the same for twins.",
    bereavement:
      "The law gives “the usual free hours and days” without a figure. Agreements set the days.",
    marriage: "As for a death: no figure in the law.",
  },
  sources: [
    {
      url: "https://www.gesetze.li/konso/pdf/1003001000",
      what: "Civil Code (ABGB) § 1173a, arts 29 to 34b, in the version of 1 April 2026",
      kind: "statute",
      checked: "2026-12-31",
    },
    {
      url: "https://www.llv.li/serviceportal2/amtsstellen/stabstelle-regierungskanzlei/bua_027_postulatsbeantwortung-trauerzeit.pdf",
      what: "The government’s answer on bereavement leave: no figure in the law",
      kind: "official",
      checked,
    },
  ],
  cannotHold: [
    "The law asks for 2 weeks in a row only for young Workers. The Policy asks it for everyone, and doesn’t stop anyone booking less.",
    "That Holidays don’t use annual leave is practice. No text was found that says so.",
    "Parental leave isn’t in this Policy. Give it a Type of its own.",
  ],
  forEachWorker: [
    `Is under 20: they’re due 5 weeks, so add 5 days of Annual leave with a Yearly addition. Its last Leave year is the one in which they turn 20. ${cutToAnotherWeek}`,
    "Has a newborn who stays in hospital for 2 weeks or more: add the stay, up to 8 weeks, to their Maternity leave with an Adjustment.",
    "Loses the other parent soon after the birth: add 2 weeks to their Maternity leave with an Adjustment.",
    "Falls ill during Paternity leave: give those days again with an Adjustment.",
  ],
};
