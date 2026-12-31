import { cutForPartTimers } from "../part-timers.ts";
import type { CountryTemplate } from "../template.ts";

const checked = "2026-12-28";

export const slovenia: CountryTemplate = {
  country: "SI",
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
          wholeFirstYear: false,
          accrual: "upfront",
          waitingPeriod: "none",
          carryOver: {
            tiers: [{ cap: "unlimited", expiryMonths: 6 }],
            deficitCarries: false,
            protectedBy: [
              { typeId: "sickness", expiryMonths: 15 },
              { typeId: "maternity", expiryMonths: 15 },
              { typeId: "paternity", expiryMonths: 15 },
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
          allowance: 105,
          allowanceForSeveral: null,
          window: { opensWeeksBefore: 4, closes: { count: 15, unit: "weeks" } },
          mostBlocks: null,
        },
      },
      paternity: {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "arrival",
          unit: "calendarDays",
          allowance: 15,
          allowanceForSeveral: 25,
          window: { opensWeeksBefore: 0, closes: { count: 3, unit: "months" } },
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
          gives: { allowance: 1, deadline: null, mostBlocks: null },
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
      "4 weeks. Leave missed for sickness, maternity or childcare may be taken until 31 March of the year after next.",
    sickness:
      "Recorded and not counted. No limit on the days off was confirmed.",
    maternity: "From 28 days before the due date.",
    paternity: "Before the child is 3 months old.",
    bereavement: "At least a day for a spouse, partner, child or parent.",
    marriage: "At least a day.",
  },
  sources: [
    {
      url: "https://pisrs.si/pregledPredpisa?id=ZAKO5944",
      what: "Employment Relationships Act (ZDR-1), its page and versions",
      kind: "statute",
      checked,
    },
    {
      url: "https://pisrs.si/api/datoteke/integracije/358535670",
      what: "The same act, consolidated version 14: arts 159 to 165",
      kind: "statute",
      checked: "2026-12-31",
    },
    {
      url: "https://www.gov.si/teme/pravice-ob-rojstvu-otroka/",
      what: "Maternity, paternity and parental leave",
      kind: "official",
      checked,
    },
  ],
  cannotHold: [
    "A day more of Annual leave goes to each parent for every child under 15. It needs a Yearly addition for each child.",
    "Paid days for personal events are 7 a year at most, all together. Here each event has its own day.",
    "Parental leave of 160 days for each parent isn’t in this Policy. Give it a Type of its own.",
  ],
  forEachWorker: [
    `Has children under 15: add a day of Annual leave for each child with a Yearly addition of its own. Its last Leave year is the one in which the child turns 15. ${cutForPartTimers}`,
    `Is an older Worker, has a disability or a physical impairment of 60% or more, or cares for a child who needs special care: add 3 days of Annual leave with a Yearly addition. ${cutForPartTimers}`,
    "Joins or leaves part-way through the year: Time gives their share to the half day. Make up what the law rounds to a whole day with an Adjustment.",
    "Has three or more children born together: add 10 days to the father’s Paternity leave for each after the second with an Adjustment.",
    "Has an accident that hits them hard, or takes a child to their first day at school: the law gives a paid day for each. Record it under a Type of its own.",
  ],
};
