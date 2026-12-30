import type { CountryTemplate } from "../template.ts";

const checked = "2026-12-30";

export const malawi: CountryTemplate = {
  country: "MW",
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
          allowance: 15,
          proRate: true,
          scalesUp: true,
          accrual: "monthly",
          waitingPeriod: "none",
          carryOver: {
            tiers: [{ cap: "unlimited", expiryMonths: null }],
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
          allowance: 60,
          proRate: true,
          scalesUp: true,
          wholeFirstYear: true,
          wholeLastYearFrom: "first",
          accrual: "upfront",
          waitingPeriod: {
            length: 12,
            unit: "months",
            variant: "creditedAtEnd",
          },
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
          allowance: 8,
          allowanceForSeveral: null,
          window: {
            opensWeeksBefore: 10,
            closes: { count: 12, unit: "weeks" },
          },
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
          window: { opensWeeksBefore: 4, closes: { count: 3, unit: "months" } },
          mostBlocks: null,
        },
      },
      bereavement: "none",
      marriage: "none",
    },
  },
  about: {
    annual:
      "15 Working days on a five-day week and 18 on six, and a share by service in a part year (s.44). Holidays inside it don’t count (s.45).",
    sickness:
      "12 weeks a year, after 12 months’ service, with a medical certificate: 4 on full pay and 8 on half (s.46). That’s 60 Working days on a five-day week and 72 on six.",
    maternity:
      "8 weeks (s.47). The law doesn’t say when they start, so the Window here holds all of them before the birth or after it. It opens 2 weeks sooner than that, for a baby who comes late.",
    paternity:
      "2 weeks on full pay, since 2021 (s.47A). The law sets no dates for it, so the Window here is a wide one.",
  },
  sources: [
    {
      url: "https://www.ecammw.com/download/the-employment-amendment-act-2021-gazetted/",
      what: "Employment (Amendment) Act 17 of 2021, a scan of the gazetted Act on the employers’ association’s site: ss.6 to 8, which add 2 weeks’ paternity leave and leave the other amounts alone",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.wipo.int/wipolex/en/legislation/details/11272",
      what: "Employment Act 6 of 2000, as enacted, in WIPO Lex: ss.2 and 44 to 49",
      kind: "statute",
      checked,
    },
    {
      url: "https://wageindicator.org/en-mw/work-in-malawi/labour-law/family-responsibilities",
      what: "WageIndicator, March 2026: paternity leave since 2021, and no special leave",
      kind: "secondary",
      checked,
    },
    {
      url: "https://www.worldbank.org/content/dam/sites/wbl/documents/pilot/2024-nov-14/WBL24_2-0_Malawi.pdf",
      what: "World Bank, 2024: paternity leave is in s.47A, by s.8 of the Employment (Amendment) Act 2021",
      kind: "secondary",
      checked,
    },
    {
      url: "https://wageindicator.org/en-mw/work-in-malawi/labour-law/annual-leave-and-holidays",
      what: "WageIndicator, March 2026: 15 and 18 Working days, after the changes of 2021",
      kind: "secondary",
      checked,
    },
    {
      url: "https://wageindicator.org/en-mw/work-in-malawi/labour-law/maternity-and-work",
      what: "WageIndicator, March 2026: 8 weeks of maternity leave, after the changes of 2021",
      kind: "secondary",
      checked,
    },
    {
      url: "https://wageindicator.org/en-mw/work-in-malawi/labour-law/sick-leave",
      what: "WageIndicator, March 2026: 4 and 8 weeks of sick leave, after the changes of 2021",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    "Maternity and paternity leave are each owed once in every 3 years. Time gives them for every birth.",
    "Annual leave must be taken within 6 months of falling due, unless both agree to save it up. Time doesn’t check that, and never lets it lapse.",
    "The law names amounts for five and six days a week only. Someone on fewer days has a share here, which is the same 3 weeks.",
    "The law gives no leave for a marriage or a death.",
    "Breaks to breastfeed, two of 30 minutes a day for 6 months, aren’t in this Policy.",
  ],
  forEachWorker: [
    "Is ill from the pregnancy or birth, or has a baby who is, by a medical certificate: the law gives her the extra Maternity leave a doctor recommends. Add it with an Adjustment that also makes its Window close later (s.47).",
  ],
};
