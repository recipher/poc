import type { CountryTemplate } from "../template.ts";

const checked = "2026-12-28";

export const finland: CountryTemplate = {
  country: "FI",
  version: 3,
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
          unit: "calendarDays",
          dayCount: { days: "exceptHolidaysAndRestDay", restDay: 7 },
          allowance: 30,
          accrual: "monthly",
          canBeTaken: "nextYear",
          waitingPeriod: "none",
          carryOver: {
            tiers: [{ cap: "unlimited", expiryMonths: 13 }],
            deficitCarries: false,
            protectedBy: [
              { typeId: "sickness", expiryMonths: 24 },
              { typeId: "maternity", expiryMonths: 24 },
              { typeId: "paternity", expiryMonths: 24 },
            ],
          },
          schedulingRules: [
            {
              kind: "requirement",
              id: "summer-block",
              length: { amount: 12, unit: "days" },
              season: { from: { day: 2, month: 5 }, to: { day: 30, month: 9 } },
            },
            {
              kind: "total",
              id: "summer-leave",
              length: { amount: 24, unit: "days" },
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
          dayCount: { days: "exceptHolidaysAndRestDay", restDay: 7 },
          allowance: 200,
          allowanceForSeveral: 242,
          window: { opensWeeksBefore: 6, closes: { count: 2, unit: "years" } },
          mostBlocks: null,
        },
      },
      paternity: {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "arrival",
          unit: "calendarDays",
          dayCount: { days: "exceptHolidaysAndRestDay", restDay: 7 },
          allowance: 160,
          allowanceForSeveral: 202,
          window: { opensWeeksBefore: 0, closes: { count: 2, unit: "years" } },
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
      marriage: "none",
    },
  },
  about: {
    annual:
      "2.5 days a month, counted Monday to Saturday, so that a full week of leave uses 6. Earned from April to March and usable from the next 1 April, though the season starts on 2 May. 24 of the days belong between then and 30 September. By agreement, leave may be taken from the 1 January before: Time warns, and an Approver can still approve it.",
    sickness: "Recorded and not counted: the law limits the pay, not the days.",
    maternity:
      "40 days’ pregnancy leave and 160 days’ parental leave, counted Monday to Saturday. Twins add 42 for each parent.",
    paternity:
      "The other parent’s 160 days of parental leave, until the child is 2.",
    bereavement:
      "The law gives an absence for compelling family reasons, without a figure. Agreements usually give the day of the funeral.",
  },
  sources: [
    {
      url: "https://www.finlex.fi/fi/lainsaadanto/2005/162",
      what: "Annual Holidays Act (162/2005): §§ 4, 5, 20, 21 and 24 to 27",
      kind: "statute",
      checked: "2026-12-30",
    },
    {
      url: "https://www.edilex.fi/tn/32838.pdf",
      what: "Labour Council opinion TN 1497-24: Saturdays are days of leave",
      kind: "official",
      checked,
    },
    {
      url: "https://www.edilex.fi/forfattningssamling/20260943.pdf",
      what: "Act 943/2026, on saved leave from 1 January 2027",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.edilex.fi/forfattningssamling/20260962.pdf",
      what: "Act 962/2026, on the Labour Council’s opinions",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.kela.fi/tyonantajat-raskaus-ja-vanhempainvapaat",
      what: "Kela, for employers: 40 and 160 weekdays, and 84 more for each extra child",
      kind: "official",
      checked,
    },
    {
      url: "https://www.kela.fi/vanhempainvapaalla",
      what: "Kela, for parents: 202 days each with twins, 244 with triplets",
      kind: "official",
      checked,
    },
  ],
  cannotHold: [
    "Leave that illness kept a Worker from taking can last until the end of the calendar year after its season. Here illness up to 31 March keeps it for 24 months more, and illness after that keeps none past 30 April.",
    "Someone employed for under a year by 31 March earns 2 days a month, not 2.5. Here everyone earns 2.5.",
    "The law puts 24 of the days in summer. The Policy asks for 12 in a row, and Approvers watch the rest.",
    "Christmas Eve, Midsummer Eve and Easter Saturday aren’t days of leave. They only stop counting once they’re Holidays.",
    "Parents may pass up to 63 days of parental leave to each other. Time can’t move them.",
    "Leave of 3 days or less mustn’t take in a day off unless the Worker agrees. Enter just the days they’d have worked.",
  ],
  forEachWorker: [
    "Was employed before Time was in use: add what they haven’t taken of the Annual leave they earned to last 31 March to this Leave year with an Adjustment.",
    "Was too ill after 31 March to take their leave before it lapsed on 30 April: add it to the new Leave year with an Adjustment. It must be taken by 31 December.",
    "Works in Finland: add Christmas Eve, Midsummer Eve and Easter Saturday to its Holidays, once for everyone.",
    "Is the only parent: add the other parent’s 160 days to theirs with an Adjustment.",
    "Has three or more babies at once: add 42 days for each child after the second with an Adjustment.",
    "Passes days of parental leave to the other parent: take them off one with an Adjustment and add them to the other.",
    "Saves leave beyond 24 days by agreement: add it to the later Leave year with an Adjustment.",
  ],
};
