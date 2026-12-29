import type { CountryTemplate } from "../template.ts";

/** The day each source here was opened. */
const checked = "2026-12-28";

/** One more day every two years from the third year’s service, to 25 (art. 60). */
const extraDays = Array.from({ length: 10 }, (_, index) => ({
  months: 36 + index * 24,
  allowance: 16 + index,
}));

/** South Korea’s statutory minimum. */
export const southKorea: CountryTemplate = {
  country: "KR",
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
          allowance: 11,
          steps: {
            countFrom: "reachedIn",
            list: [{ months: 12, allowance: 15 }, ...extraDays],
          },
          proRate: false,
          wholeFirstYear: false,
          accrual: "upfront",
          waitingPeriod: "none",
          carryOver: {
            tiers: [{ cap: null, expiryMonths: null }],
            deficitCarries: false,
            protectedBy: [],
          },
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
          allowance: 90,
          allowanceForSeveral: 120,
          window: { opensWeeksBefore: 9, closes: { count: 18, unit: "weeks" } },
          mostBlocks: null,
        },
      },
      paternity: {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "arrival",
          unit: "days",
          allowance: 20,
          allowanceForSeveral: null,
          window: { opensWeeksBefore: 8, closes: { count: 18, unit: "weeks" } },
          mostBlocks: 4,
        },
      },
      bereavement: "none",
      marriage: "none",
    },
  },
  about: {
    annual:
      "A day a month in the first year, 15 after it, and one more every 2 years from the third, to 25. Nothing read cuts this for part-timers, so nobody’s is pro-rated.",
    sickness:
      "Recorded and not counted: the law gives no sick leave outside work injuries.",
    maternity:
      "90 days, 45 of them after the birth, or 120 and 60 for twins or more.",
    paternity:
      "From 50 days before the expected date to 120 after the birth, in up to 4 parts. The law says only “days”: they’re Working days here, which never give less.",
  },
  sources: [
    {
      url: "https://elaw.klri.re.kr/eng_service/lawViewContent.do?hseq=59932",
      what: "Labor Standards Act, an older version in English: arts.60 and 74",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.law.go.kr/%EB%B2%95%EB%A0%B9/%EA%B7%BC%EB%A1%9C%EA%B8%B0%EC%A4%80%EB%B2%95",
      what: "Labor Standards Act, as in force from 10 December 2026: arts.60 to 62",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.jil.go.jp/foreign/jihou/2026/10/korea_01.html",
      what: "Japan Institute for Labour Policy: the spouse’s leave from 18 September 2026, and leave for a miscarriage",
      kind: "secondary",
      checked,
    },
    {
      url: "https://www.kimchang.com/en/insights/detail.kc?sch_section=4&idx=31068",
      what: "Kim & Chang: 20 days in 4 parts, and 100 days for a premature birth",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    "The first year’s days come one a month. Here all 11 come at the start.",
    "A year’s days need 80% attendance. Here everyone has them.",
    "Workplaces of 4 people or fewer needn’t give annual leave. Here everyone has it.",
    "Up to 5 days for a partner’s miscarriage or stillbirth, new from 18 September 2026, isn’t here: give it a Type of its own.",
    "Childcare leave and days to care for family aren’t here either.",
    "From the second year Annual leave falls due whole on each anniversary. Time still cuts it to a share for someone who leaves part-way through a Leave year.",
  ],
  forEachWorker: [
    "Has a premature baby who needs intensive care: add 10 calendar days to their Maternity leave with an Adjustment.",
    "Leaves part-way through a Leave year, after their first 12 months: give them the whole of that year’s Annual leave, not a share, with an Adjustment.",
  ],
};
