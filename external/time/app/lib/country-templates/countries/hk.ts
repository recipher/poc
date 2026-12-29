import type { CountryTemplate } from "../template.ts";

/** The day each source here was opened. */
const checked = "2026-12-28";

/** Hong Kong’s statutory minimum, by the Employment Ordinance. */
export const hongKong: CountryTemplate = {
  country: "HK",
  version: 1,
  lawAsOf: "2027-01-01",
  grade: "workaround",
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
          allowance: 7,
          steps: {
            countFrom: "reachedIn",
            list: [
              { months: 36, allowance: 8 },
              { months: 48, allowance: 9 },
              { months: 60, allowance: 10 },
              { months: 72, allowance: 11 },
              { months: 84, allowance: 12 },
              { months: 96, allowance: 13 },
              { months: 108, allowance: 14 },
            ],
          },
          proRate: false,
          wholeFirstYear: false,
          accrual: "upfront",
          waitingPeriod: {
            length: 12,
            unit: "months",
            variant: "nothingUntilEnd",
          },
          carryOver: {
            tiers: [{ cap: null, expiryMonths: null }],
            deficitCarries: false,
            protectedBy: [],
          },
          schedulingRules: [
            {
              kind: "requirement",
              id: "in-one-go",
              length: { amount: 4, unit: "days" },
            },
          ],
        },
      },
      sickness: {
        approval: false,
        backdating: "unlimited",
        counting: {
          per: "leaveYear",
          unit: "days",
          allowance: 24,
          steps: {
            countFrom: "reachedIn",
            list: [{ months: 12, allowance: 48 }],
          },
          proRate: false,
          accrual: "monthly",
          waitingPeriod: "none",
          carryOver: {
            tiers: [{ cap: 120, expiryMonths: null }],
            deficitCarries: false,
            protectedBy: [],
          },
        },
      },
      maternity: {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "arrival",
          unit: "weeks",
          allowance: 14,
          allowanceForSeveral: null,
          window: { opensWeeksBefore: 4, closes: { count: 14, unit: "weeks" } },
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
          window: { opensWeeksBefore: 4, closes: { count: 14, unit: "weeks" } },
          mostBlocks: null,
        },
      },
      bereavement: "none",
      marriage: "none",
    },
  },
  about: {
    annual:
      "Earned in one year and taken in the next, so each Step comes a year after the service it’s for. Nothing read cuts this for part-timers, so nobody’s is pro-rated.",
    sickness:
      "2 paid sickness days a month in the first year and 4 after, to 120 at any time. Only absences of 4 days or more use them.",
    maternity: "14 weeks together, from 2 to 4 weeks before the expected date.",
  },
  sources: [
    {
      url: "https://www.labour.gov.hk/eng/public/wcp/ConciseGuide/04.pdf",
      what: "Labour Department’s Concise Guide, chapter 4: annual leave",
      kind: "official",
      checked,
    },
    {
      url: "https://www.labour.gov.hk/eng/public/wcp/ConciseGuide/05.pdf",
      what: "Chapter 5: how paid sickness days build up",
      kind: "official",
      checked,
    },
    {
      url: "https://www.labour.gov.hk/eng/public/wcp/ConciseGuide/06.pdf",
      what: "Chapter 6: maternity leave",
      kind: "official",
      checked,
    },
    {
      url: "https://www.labour.gov.hk/eng/public/wcp/ConciseGuide/07.pdf",
      what: "Chapter 7: paternity leave",
      kind: "official",
      checked,
    },
  ],
  cannotHold: [
    "Paid sickness days stop at 120. Here up to 120 carry over and the year’s 48 come on top.",
    "Annual leave of 10 days or fewer is taken together, but for up to 3 days somebody asks to take apart; of more, 7 days are together. The Requirement here is 4 days, right for 7 days’ leave.",
    "The Guide says a rest day inside annual leave is replaced by another. It doesn’t settle whether a Saturday nobody works may use a day: here it never does.",
    "A year’s Annual leave is earned in the year before it. Time still cuts it to a share for someone who leaves part-way through the year they take it in.",
  ],
  forEachWorker: [
    "Is off sick for under 4 days in a row: add those days back to their Sickness with an Adjustment, as such absences use none.",
    "Is ill from the pregnancy or the birth: add up to 4 weeks to their Maternity leave with an Adjustment that also makes its Window close later.",
    "Has their baby after the expected date: add the days between, in whole weeks, to their Maternity leave with an Adjustment.",
    "Leaves part-way through a Leave year, after their first 12 months: give them the whole of that year’s Annual leave, not a share, with an Adjustment.",
  ],
};
