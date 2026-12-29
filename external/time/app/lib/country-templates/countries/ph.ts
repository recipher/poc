import type { CountryTemplate } from "../template.ts";

/** The day each source here was opened. */
const checked = "2026-12-28";

/** The Philippines’ statutory minimum. */
export const philippines: CountryTemplate = {
  country: "PH",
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
          allowance: 5,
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
          allowance: 135,
          allowanceForSeveral: null,
          window: {
            opensWeeksBefore: 18,
            closes: { count: 20, unit: "weeks" },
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
          allowance: 7,
          allowanceForSeveral: null,
          window: { opensWeeksBefore: 4, closes: { count: 9, unit: "weeks" } },
          mostBlocks: null,
        },
      },
      bereavement: "none",
      marriage: "none",
    },
  },
  about: {
    annual:
      "Service incentive leave: 5 days after a year, paid out if unused. Nothing read cuts this for part-timers, so nobody’s is pro-rated.",
    sickness:
      "Recorded and not counted: the law gives no sick leave of its own. Social security pays a benefit.",
    maternity:
      "105 days, and the 30 more she may take unpaid. At least 60 days follow the birth.",
    paternity: "7 working days, before the birth or up to 60 days after it.",
  },
  sources: [
    {
      url: "https://lawphil.net/statutes/presdecs/pd1974/pd_442_1974.html",
      what: "Labor Code of 1974: art.95, service incentive leave",
      kind: "statute",
      checked,
    },
    {
      url: "https://lawphil.net/statutes/repacts/ra2019/ra_11210_2019.html",
      what: "Republic Act 11210: maternity leave",
      kind: "statute",
      checked,
    },
    {
      url: "https://lawphil.net/statutes/repacts/ra1996/ra_8187_1996.html",
      what: "Republic Act 8187: paternity leave",
      kind: "statute",
      checked,
    },
    {
      url: "https://chanrobles.com/PDF.LAWS/IMPLEMENTING%20RULES%20AND%20REGULATIONS%20OF%20REPUBLIC%20ACT%20NO.%208187%20FOR%20THE%20PRIVATE%20SECTOR.pdf",
      what: "Its rules for the private sector: 7 working days, within 60 days of the birth",
      kind: "statute",
      checked,
    },
    {
      url: "https://sea.peoplemattersglobal.com/news/economy-policy/philippines-moves-to-double-paid-leave-from-5-to-10-days-49518",
      what: "The bill for 10 days’ service incentive leave, still a bill",
      kind: "secondary",
      checked,
    },
    {
      url: "https://www.tilleke.com/wp-content/uploads/2026/12/Tilleke-DNA-Legal-Comparative-Guide-Employment-2026.pdf",
      what: "Drew Network Asia and Tilleke & Gibbins, comparative employment guide, December 2026: the Philippines",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    "Employers with under 10 workers needn’t give service incentive leave. Here everyone has it.",
    "The 30 unpaid days of maternity leave are her choice. Time counts all 135 as one amount.",
    "Paternity leave is for married men, for the first 4 births. Here everyone has it.",
    "Leave for solo parents, for victims of violence and after gynaecological surgery wasn’t checked, so it isn’t here.",
    "A year’s Annual leave is earned in the year before it. Time still cuts it to a share for someone who leaves part-way through the year they take it in.",
  ],
  forEachWorker: [
    "Is a solo parent: add 15 calendar days to her Maternity leave with an Adjustment that also makes its Window close later.",
    "Passes up to 7 days of maternity leave to the father: subtract them from hers and add them to his Paternity leave, each with an Adjustment.",
    "Loses the pregnancy: put in that day as the Arrival’s date, so that the Window runs from it. She has 60 days.",
    "Leaves part-way through a Leave year, after their first 12 months: give them the whole of that year’s Annual leave, not a share, with an Adjustment.",
  ],
};
