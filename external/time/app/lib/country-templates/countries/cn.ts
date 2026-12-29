import type { CountryTemplate } from "../template.ts";

/** The day each source here was opened. */
const checked = "2026-12-28";

/** China’s statutory minimum, nationally. Provinces give more. */
export const china: CountryTemplate = {
  country: "CN",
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
          allowance: 5,
          steps: {
            countFrom: "reachedIn",
            list: [
              { months: 120, allowance: 10 },
              { months: 240, allowance: 15 },
            ],
          },
          proRate: false,
          wholeFirstYear: false,
          accrual: "upfront",
          waitingPeriod: "none",
          carryOver: {
            tiers: [{ cap: "unlimited", expiryMonths: 12 }],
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
          allowance: 98,
          allowanceForSeveral: 113,
          window: { opensWeeksBefore: 9, closes: { count: 17, unit: "weeks" } },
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
          gives: { allowance: 3, deadline: null, mostBlocks: null },
        },
      },
      marriage: {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "occasion",
          unit: "days",
          proRate: false,
          gives: { allowance: 3, deadline: null, mostBlocks: null },
        },
      },
    },
  },
  about: {
    annual:
      "By years worked in all, for any employer: 5 days from 1 year, 10 from 10 and 15 from 20. Nothing read cuts this for part-timers, so nobody’s is pro-rated.",
    sickness:
      "Recorded and not counted: the law protects a medical treatment period, by service, not days a year.",
    maternity: "98 days, and 15 more for each child after the first.",
    bereavement:
      "For the death of a parent, spouse or child: 1 to 3 days by a notice of 1980, so 3 here.",
    marriage:
      "1 to 3 days by a notice of 1980, so 3 here. Most provinces give more.",
  },
  sources: [
    {
      url: "http://www.gov.cn/flfg/2007-12/16/content_835527.htm",
      what: "Regulations on Paid Annual Leave of Employees, State Council Order 514: arts.2 to 5",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.gov.cn/gongbao/content/2009/content_1265995.htm",
      what: "Implementing Measures for annual leave in enterprises: arts.3 to 6",
      kind: "statute",
      checked,
    },
    {
      url: "https://english.shanghai.gov.cn/en-PaidLeave/20231216/c778dd9402a74e5c855504f0877e9c8c.html",
      what: "Shanghai: 98 days’ maternity leave nationally, 15 for each extra child, and marriage leave of 1 to 3 days",
      kind: "official",
      checked,
    },
    {
      url: "https://www.fadada.com/article/Basics-003475",
      what: "The notice of 1980 on marriage and bereavement leave, quoted",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    "Almost every province gives far more maternity, paternity and marriage leave, such as 158 days’ maternity leave in Shanghai. Set those in Region Policies.",
    "Annual leave starts after 12 months’ work for any employers. Here nobody waits.",
    "Long sick leave takes away a year’s annual leave. Here it never does.",
    "The notice of 1980 was read only as quoted elsewhere. It was written for state enterprises, and it adds time to travel: agree that apart.",
  ],
  forEachWorker: [
    "Worked for other employers before: set their Service date earlier by those years, so their 10 and 15 days come when they should.",
    "Has a difficult birth: add 15 calendar days to their Maternity leave with an Adjustment.",
    "Works in a province that gives more, with no Region Policy for it yet: add the difference with an Adjustment.",
  ],
};
