import type { CountryTemplate } from "../template.ts";

/** The day each source here was opened. */
const checked = "2026-12-28";

/** Japan’s statutory minimum. */
export const japan: CountryTemplate = {
  country: "JP",
  version: 1,
  lawAsOf: "2027-01-01",
  grade: "fits",
  setup: {
    leaveYear: { from: "startDate", months: 6 },
    holidays: { kind: "fixed" },
    timesheet: null,
    entries: {
      annual: {
        approval: true,
        backdating: "none",
        counting: {
          per: "leaveYear",
          unit: "days",
          allowance: 10,
          steps: {
            countFrom: "reachedIn",
            list: [
              { months: 18, allowance: 11 },
              { months: 30, allowance: 12 },
              { months: 42, allowance: 14 },
              { months: 54, allowance: 16 },
              { months: 66, allowance: 18 },
              { months: 78, allowance: 20 },
            ],
          },
          proRate: true,
          wholeFirstYear: false,
          accrual: "upfront",
          waitingPeriod: {
            length: 6,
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
              kind: "total",
              id: "five-days",
              length: { amount: 5, unit: "days" },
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
          allowanceForSeveral: 22,
          window: { opensWeeksBefore: 14, closes: { count: 8, unit: "weeks" } },
          mostBlocks: null,
        },
      },
      paternity: {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "arrival",
          unit: "weeks",
          allowance: 4,
          allowanceForSeveral: null,
          window: { opensWeeksBefore: 0, closes: { count: 8, unit: "weeks" } },
          mostBlocks: 2,
        },
      },
      bereavement: "none",
      marriage: "none",
    },
  },
  about: {
    annual:
      "10 days after 6 months, then more on the same date each year, to 20. Each year’s last two years. Pro-rated days are never fewer than the table for part-timers gives.",
    sickness: "Recorded and not counted: the law gives no sick leave.",
    maternity: "6 weeks before the birth, 14 for twins or more, and 8 after.",
    paternity:
      "Childcare leave at birth, in one or two Blocks. Its 4 weeks count every day.",
  },
  sources: [
    {
      url: "https://laws.e-gov.go.jp/law/322AC0000000049",
      what: "Labour Standards Act: arts.39, 65 and 115",
      kind: "statute",
      checked,
    },
    {
      url: "https://laws.e-gov.go.jp/law/403AC0000000076",
      what: "Childcare and Family Care Leave Act: art.9-2",
      kind: "statute",
      checked,
    },
    {
      url: "https://laws.e-gov.go.jp/law/322M40000100023",
      what: "Enforcement Rules of the Labour Standards Act: art.24-3, for those who work fewer days",
      kind: "statute",
      checked,
    },
    {
      url: "https://jsite.mhlw.go.jp/gunma-roudoukyoku/content/contents/001853014.pdf",
      what: "Gunma Labour Bureau: when childcare leave at birth may be taken, for early and late babies",
      kind: "official",
      checked,
    },
  ],
  cannotHold: [
    "Annual leave needs 80% attendance. Here everyone has it.",
    "The Window before the birth is 6 weeks for one child and 14 for more. Here it’s 14 for everyone.",
    "The Requirement to take 5 days is only for those given 10 or more. Time shows it to everyone.",
    "Childcare leave to a child’s first birthday or later, and days to nurse or care for family, aren’t here: give each a Type of its own.",
    "Annual leave falls due whole after 6 months, and on the same date each year. Time still cuts it to a share for someone who leaves part-way through the year after.",
  ],
  forEachWorker: [
    "Has their baby after the expected date: add the days it was late, in whole weeks, to their Maternity leave with an Adjustment.",
    "Has their partner’s baby before the expected date: his leave runs to 8 weeks after that date, so make his Paternity leave’s Window close later with an Adjustment.",
    "Works 30 hours a week or more on under 5 days: they’re owed a full-timer’s Annual leave, so make up the rest each Leave year with an Adjustment.",
    "Leaves part-way through a Leave year, after their first 6 months: give them the whole of that year’s Annual leave, not a share, with an Adjustment.",
  ],
};
