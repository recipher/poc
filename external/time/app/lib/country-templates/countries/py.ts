import type { CountryTemplate } from "../template.ts";

/** The day each source here was opened. */
const checked = "2026-12-28";

/** Paraguay’s statutory minimum, by the Código del Trabajo and Ley 5508. */
export const paraguay: CountryTemplate = {
  country: "PY",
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
          unit: "calendarDays",
          dayCount: { days: "exceptHolidaysAndRestDay", restDay: 7 },
          allowance: 12,
          steps: {
            countFrom: "reachedIn",
            list: [
              { months: 60, allowance: 18 },
              { months: 120, allowance: 30 },
            ],
          },
          wholeFirstYear: false,
          accrual: "upfront",
          waitingPeriod: {
            length: 12,
            unit: "months",
            variant: "nothingUntilEnd",
          },
          carryOver: {
            tiers: [{ cap: "unlimited", expiryMonths: null }],
            deficitCarries: false,
            protectedBy: [],
          },
          schedulingRules: [
            { kind: "shortestBlock", length: { amount: 6, unit: "days" } },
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
          allowance: 126,
          allowanceForSeveral: 157,
          window: { opensWeeksBefore: 2, closes: { count: 23, unit: "weeks" } },
          mostBlocks: 1,
        },
      },
      paternity: {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "arrival",
          unit: "weeks",
          allowance: 2,
          allowanceForSeveral: null,
          window: { opensWeeksBefore: 0, closes: { count: 3, unit: "months" } },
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
          gives: { allowance: 4, deadline: null, mostBlocks: 1 },
        },
      },
      marriage: {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "occasion",
          unit: "days",
          proRate: false,
          gives: { allowance: 3, deadline: null, mostBlocks: 1 },
        },
      },
    },
  },
  about: {
    annual:
      "Counted Monday to Saturday, without public holidays, so a Saturday off costs a day. It may be split into parts of at least 6 days if the Worker asks.",
    sickness:
      "Recorded and not counted: 26 weeks is a limit on social security’s benefit, not on the leave.",
    maternity:
      "18 weeks, and a month more for twins. Up to 2 weeks may be before the birth.",
    paternity: "14 days in a row, from the birth.",
    bereavement:
      "For a spouse, child, parent, grandparent, brother or sister. The Code says only “días”: they’re Working days here.",
    marriage: "The Code says only “días”: they’re Working days here.",
  },
  sources: [
    {
      url: "https://www.pj.gov.py/ebook/libros_files/Derecho_Labora-Tomo2-Vol2.pdf",
      what: "Código del Trabajo, the Supreme Court’s edition: arts. 127 and 218 as amended by Ley 496/95",
      kind: "official",
      checked,
    },
    {
      url: "https://oig.cepal.org/sites/default/files/1993_ley213_pry.pdf",
      what: "Código del Trabajo, Ley 213/93: arts. 62 and 218 to 226",
      kind: "statute",
      checked,
    },
    {
      url: "https://mic.gov.py/wp-content/uploads/2024/11/LEY-N%C2%B0-5508-2015-MATERNIDAD.pdf",
      what: "Ley 5508/2015: art. 11, on maternity leave",
      kind: "statute",
      checked,
    },
    {
      url: "https://oig.cepal.org/sites/default/files/2017_dto7550_pry_0.pdf",
      what: "Decree 7550/2017: arts. 11 to 15, on maternity and paternity leave",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.abc.com.py/economia/2024/12/18/vacaciones-ministerio-del-trabajo-establece-nuevo-reglamento-para-uso-en-el-sector-privado/",
      what: "Resolución 1290/2024: how leave is split and recorded",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    "Nothing found says that a Saturday someone doesn’t work is left out, so it counts here.",
    "Annual leave is to be given within 6 months of falling due, starts on a Monday, and builds up for 2 years at most, if the Worker asks. Time checks none of that, and never lets it lapse.",
    "Ley 7534/2025 changed art. 11 of Ley 5508. Its text couldn’t be opened, so check it before adopting this.",
    "A year’s Annual leave is earned in the year before it. Time still cuts it to a share for someone who leaves part-way through the year they take it in.",
  ],
  forEachWorker: [
    "Is under 18: make their Annual leave 30 days each Leave year with an Adjustment.",
    "Has a baby born before week 35 or under 2 kg, or one who needs special care: make their Maternity leave 24 weeks with an Adjustment that also makes its Window close later.",
    "Has triplets or more: add 31 days to their Maternity leave for each child after the second with an Adjustment that also makes its Window close later.",
    "Leaves part-way through a Leave year, after their first 12 months: give them the whole of that year’s Annual leave, not a share, with an Adjustment.",
  ],
};
