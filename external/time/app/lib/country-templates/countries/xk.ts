import type { CountryTemplate } from "../template.ts";

/** The day each source here was opened. */
const checked = "2026-12-28";

/** Kosovo’s statutory minimum. */
export const kosovo: CountryTemplate = {
  country: "XK",
  version: 1,
  lawAsOf: "2027-01-01",
  grade: "workaround",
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
          steps: {
            countFrom: "reachedIn",
            list: [
              { months: 60, allowance: 21 },
              { months: 120, allowance: 22 },
              { months: 180, allowance: 23 },
              { months: 240, allowance: 24 },
              { months: 300, allowance: 25 },
              { months: 360, allowance: 26 },
              { months: 420, allowance: 27 },
              { months: 480, allowance: 28 },
            ],
          },
          proRate: true,
          scalesUp: true,
          wholeFirstYear: false,
          accrual: "upfront",
          waitingPeriod: "none",
          carryOver: {
            tiers: [{ cap: "unlimited", expiryMonths: 6 }],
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
        counting: {
          per: "leaveYear",
          unit: "days",
          allowance: 20,
          proRate: false,
          wholeFirstYear: true,
          accrual: "upfront",
          waitingPeriod: "none",
          carryOver: {
            tiers: [{ cap: null, expiryMonths: null }],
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
          unit: "calendarDays",
          allowance: 366,
          allowanceForSeveral: null,
          window: { opensWeeksBefore: 7, closes: { count: 1, unit: "years" } },
          mostBlocks: null,
        },
      },
      paternity: {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "arrival",
          unit: "days",
          allowance: 13,
          allowanceForSeveral: null,
          window: { opensWeeksBefore: 0, closes: { count: 3, unit: "years" } },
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
          gives: { allowance: 5, deadline: null, mostBlocks: null },
        },
      },
      marriage: {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "occasion",
          unit: "days",
          proRate: false,
          gives: { allowance: 5, deadline: null, mostBlocks: null },
        },
      },
    },
  },
  about: {
    annual:
      "4 weeks, and a day for every 5 years’ work with any employer. The right comes after 6 months. Here a joiner has their share of the year from the start.",
    sickness: "20 paid days a year. A joiner has all 20.",
    maternity:
      "12 months, from up to 45 days before the due date. The last 3 are unpaid and the Worker’s choice.",
    paternity:
      "3 paid days for the birth, then 2 unpaid weeks until the child is 3: 13 days on a five-day week.",
    bereavement:
      "For a close member of the family. “Days” are read as Working days.",
    marriage: "“Days” are read as Working days.",
  },
  sources: [
    {
      url: "https://gzk.rks-gov.net/ActDocumentDetail.aspx?ActID=2735",
      what: "Law on Labour 03/L-212, in Albanian, from the Official Gazette: arts 32 to 39, 49, 50 and 59",
      kind: "statute",
      checked,
    },
    {
      url: "https://csgb.gov.tr/Media/b4elsr4s/kosova_is_yasasi.pdf",
      what: "The same law in Turkish",
      kind: "statute",
      checked,
    },
  ],
  cannotHold: [
    "The extra days count work for any employer. Time counts from the Service date, so it needs setting back.",
    "Paternity leave’s paid and unpaid days are one Allowance here.",
    "The father may take the mother’s leave if she is ill, dies or leaves the child.",
  ],
  forEachWorker: [
    "Worked for other employers before: set their Service date earlier by all those years.",
    "Is the mother of a child under 3, a single parent or has a disability: add 2 days of Annual leave each Leave year with an Adjustment.",
    "Does work that harms their health: they have at least 30 days. Add what’s missing each Leave year with an Adjustment.",
    "Works a six-day week: add 2 days to their Paternity leave with an Adjustment.",
  ],
};
