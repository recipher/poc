import type { CountryTemplate } from "../template.ts";

/** The day each source here was opened. */
const checked = "2026-12-28";

/** One more day each year from the tenth year’s service, to 30 (art. 38). */
const extraDays = Array.from({ length: 15 }, (_, index) => ({
  months: 120 + index * 12,
  allowance: 16 + index,
}));

/** Taiwan’s statutory minimum. */
export const taiwan: CountryTemplate = {
  country: "TW",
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
          allowance: 3,
          steps: {
            countFrom: "reachedIn",
            list: [
              { months: 12, allowance: 7 },
              { months: 24, allowance: 10 },
              { months: 36, allowance: 14 },
              { months: 60, allowance: 15 },
              ...extraDays,
            ],
          },
          proRate: false,
          wholeFirstYear: false,
          accrual: "upfront",
          waitingPeriod: {
            length: 6,
            unit: "months",
            variant: "creditedAtEnd",
          },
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
        counting: {
          per: "leaveYear",
          unit: "days",
          allowance: 30,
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
          unit: "weeks",
          allowance: 14,
          allowanceForSeveral: null,
          window: {
            opensWeeksBefore: 14,
            closes: { count: 16, unit: "weeks" },
          },
          mostBlocks: null,
        },
      },
      paternity: {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "arrival",
          unit: "days",
          allowance: 14,
          allowanceForSeveral: null,
          window: { opensWeeksBefore: 40, closes: { count: 9, unit: "weeks" } },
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
          gives: {
            cases: [
              {
                name: "Death of a parent, adoptive parent, step-parent or spouse",
                allowance: 8,
                deadline: null,
                mostBlocks: null,
              },
              {
                name: "Death of a grandparent, a child or a spouse’s parent",
                allowance: 6,
                deadline: null,
                mostBlocks: null,
              },
              {
                name: "Death of a great-grandparent, brother, sister or spouse’s grandparent",
                allowance: 3,
                deadline: null,
                mostBlocks: null,
              },
            ],
          },
        },
      },
      marriage: {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "occasion",
          unit: "days",
          proRate: false,
          gives: {
            allowance: 14,
            deadline: { by: "finish", count: 3, unit: "months" },
            mostBlocks: null,
          },
        },
      },
    },
  },
  about: {
    annual:
      "3 days at 6 months, 7 at a year, 10 at 2, 14 at 3 and 15 at 5, then one more each year from the tenth, to 30. Nothing read cuts this for part-timers, so nobody’s is pro-rated.",
    sickness: "30 days a year outside hospital.",
    maternity:
      "14 weeks from 1 January 2027, up from 8, for any leave not finished by then.",
    paternity:
      "14 days from 1 January 2027, up from 7: for going to antenatal checks, and for the birth.",
    bereavement:
      "The law says only “days”: they’re Working days here, which never give less.",
    marriage:
      "14 working days, from 10 days before the marriage and within 3 months, or a year if the employer agrees.",
  },
  sources: [
    {
      url: "https://law.moj.gov.tw/LawClass/LawAll.aspx?pcode=N0030001",
      what: "Labor Standards Act: arts.36 to 43 and 50",
      kind: "statute",
      checked,
    },
    {
      url: "https://law.moj.gov.tw/LawClass/LawAll.aspx?pcode=N0030006",
      what: "Regulations of Leave-Taking of Workers, as changed on 30 September 2026: arts.2 to 7",
      kind: "statute",
      checked,
    },
    {
      url: "https://law.moj.gov.tw/LawClass/LawAll.aspx?pcode=N0030014",
      what: "Gender Equality in Employment Act, as changed on 2 December 2026: arts.15, 16 and 40",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.mol.gov.tw/1607/28162/28166/90735/100097/",
      what: "Ministry of Labor: how the new leave applies from 1 January 2027",
      kind: "official",
      checked,
    },
    {
      url: "https://www.mol.gov.tw/media/bdehc5zb/%E6%80%A7%E5%88%A5%E5%B9%B3%E7%AD%89%E5%B7%A5%E4%BD%9C%E6%B3%95%E6%96%BD%E8%A1%8C%E7%B4%B0%E5%89%87-%E7%99%BC%E5%B8%83%E5%85%AC%E5%91%8A-%E4%BF%AE%E6%AD%A3%E8%8D%89%E6%A1%88%E7%B8%BD%E8%AA%AA%E6%98%8E%E5%8F%8A%E4%BF%AE%E6%AD%A3%E8%8D%89%E6%A1%88%E6%A2%9D%E6%96%87%E5%B0%8D%E7%85%A7%E8%A1%A8.pdf?mediaDL=true",
      what: "The draft rules for it: paternity leave within 60 days around the birth",
      kind: "official",
      checked,
    },
    {
      url: "https://www.taipeitimes.com/News/taiwan/archives/2026/09/17/2003864438",
      what: "Marriage leave of 14 days, and when to take it",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    "The Cabinet sets the day the new maternity and paternity leave starts. The Ministry of Labor gives it as 1 January 2027, but the order itself wasn’t found.",
    "Paternity leave for the birth itself is taken within 60 days around it, by rules still in draft. Here the Window is open through the pregnancy, for the checks, and for 9 weeks after.",
    "Time in hospital has its own limit, a year within 2 years. Time counts only the 30 days outside it.",
    "Annual leave carries over only by agreement, and is paid out if not. Here it always lasts a year more.",
    "Personal leave, 14 days a year, menstrual leave and parental leave aren’t here: give each a Type of its own.",
    "Annual leave falls due whole at 6 months and on each anniversary. Time still cuts it to a share for someone who leaves part-way through a Leave year.",
    "The law gives the year’s Sickness whole. Time cuts it to a share for someone who leaves part-way through a Leave year.",
  ],
  forEachWorker: [
    "Is in hospital: add those days back to their Sickness with an Adjustment.",
    "Has used under 7 days for her antenatal checks: add what’s left to her Maternity leave with an Adjustment. The checks themselves need a Type of their own.",
    "Loses the pregnancy: put in that day as the Arrival’s date, so that the Window runs from it. After 3 months she has 4 weeks, from 2 months 2 weeks, and before that 10 days.",
    "Leaves part-way through a Leave year, after their first 6 months: give them the whole of that year’s Annual leave, not a share, with an Adjustment.",
    "Leaves part-way through a Leave year: give them the whole of that year’s Sickness, not a share, with an Adjustment.",
  ],
};
