import type { CountryTemplate } from "../template.ts";

const checked = "2026-12-30";

export const zambia: CountryTemplate = {
  country: "ZM",
  version: 1,
  lawAsOf: "2027-01-01",
  grade: "fits",
  setup: {
    leaveYear: { month: 1, day: 1 },
    holidays: { kind: "fixed" },
    timesheet: null,
    entries: {
      annual: {
        approval: true,
        backdating: "none",
        counting: {
          per: "leaveYear",
          unit: "days",
          allowance: 24,
          proRate: false,
          accrual: "monthly",
          waitingPeriod: {
            length: 12,
            unit: "months",
            variant: "creditedAtEnd",
          },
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
        counting: { per: "none", unit: "days" },
      },
      maternity: {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "arrival",
          unit: "weeks",
          allowance: 14,
          allowanceForSeveral: 18,
          window: {
            opensWeeksBefore: 12,
            closes: { count: 20, unit: "weeks" },
          },
          mostBlocks: 1,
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
          window: { opensWeeksBefore: 0, closes: { count: 2, unit: "weeks" } },
          mostBlocks: 1,
        },
      },
      bereavement: {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "leaveYear",
          unit: "days",
          allowance: 12,
          proRate: false,
          wholeFirstYear: true,
          wholeLastYearFrom: "first",
          accrual: "upfront",
          waitingPeriod: "none",
          carryOver: {
            tiers: [{ cap: null, expiryMonths: null }],
            deficitCarries: false,
            protectedBy: [],
          },
        },
      },
      marriage: "none",
    },
  },
  about: {
    annual:
      "2 days a month, to take after 12 months’ service, on top of Holidays and weekly rest (s.36). The law only says “days”: they’re Working days here, which never give less.",
    sickness:
      "Recorded and not counted: the law’s limits are for each illness, not a year. On a contract of over a year it’s 3 months on full pay and 3 on half, and after 6 months a doctor may advise ending the contract (s.38).",
    maternity:
      "14 weeks, and 4 more for two or more children, at least 6 of them after the birth (s.41).",
    paternity:
      "5 Working days in a row, within 7 days of the birth, after 12 months’ service (s.46). The Window here is a week longer, for leave that starts on the last of those days.",
    bereavement:
      "Compassionate leave: one amount of 12 days a calendar year, for the death of a spouse, parent, child or dependant, or another good reason (s.39). Don’t add a second Type for the other reasons.",
  },
  sources: [
    {
      url: "https://mmlp.co.zm/wp-content/uploads/2022/09/MMLP-The-Employment-Code-Act-No-3-of-2019.pdf",
      what: "Mulenga Mundashi Legal Practitioners: ss.36 and 37 are suspended for employees by the Regulations of 2020",
      kind: "secondary",
      checked,
    },
    {
      url: "https://faolex.fao.org/docs/pdf/zam224519.pdf",
      what: "Employment Code Act 3 of 2019, as enacted, in FAOLEX: ss.2, 3, 36 to 48 and 76, and the Fifth Schedule",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.mondaq.com/employee-rights-labour-relations/1022110/employment-code-exemption-regulations",
      what: "Corpus Legal Practitioners, May 2021: the Exemption Regulations, Statutory Instrument 48 of 2020, and s.36",
      kind: "secondary",
      checked,
    },
    {
      url: "https://wageindicator.org/en-zm/work-in-zambia/labour-law/annual-leave-and-holidays",
      what: "WageIndicator, April 2026: still 2 days a month, 24 a year",
      kind: "secondary",
      checked,
    },
    {
      url: "https://wageindicator.org/en-zm/work-in-zambia/labour-law/family-responsibilities",
      what: "WageIndicator, April 2026: paternity, compassionate and Mother’s Day leave, as the Act has them",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    "Regulations of 2020 list Annual leave among what the Act doesn’t give to an “employee”. Law firms disagree on what that means: one calls it absurd and warns employers not to rely on it, and another says the right to Annual leave is suspended. WageIndicator still gives 24 days, so they’re here. The Regulations themselves couldn’t be opened.",
    "“Mother’s Day”, a day off each month for any woman with no reason given, isn’t here (s.47). Give it a Type of its own, 1 day a month with none carried over.",
    "Family responsibility leave isn’t here: up to 7 days a calendar year to nurse a sick spouse, child or dependant, after 6 months, and 3 more for their care, health or education (s.40). Give each a Type of its own.",
    "The employer must pay for Annual leave still due when the 12 months for taking it end (s.36). Here it carries over for good, so that none is lost.",
    "The law gives temporary and casual employees no Annual leave. Give them a Policy of their own, if you leave it out.",
    "Someone who leaves before 12 months has no Annual leave here, as the Act grants it only then (s.36). WageIndicator says they’re due pay for it.",
    "On a contract of a year or less, sick pay is 26 Working days in full and 26 at half (s.38). Time doesn’t count it.",
    "Minimum wage orders of 2023 for general, shop and domestic workers may give more. They couldn’t be opened.",
    "No change to the Act was found, but Parliament’s list of Acts wasn’t searched one by one.",
  ],
  forEachWorker: [
    "Leaves before 12 months: to follow WageIndicator’s reading, that they’re due 2 days’ pay for each month worked, add those days with an Adjustment.",
    "Has a premature baby, born before 37 weeks: a doctor recommends how much more Maternity leave she has. Add it with an Adjustment that also makes its Window close later (s.41).",
    "Miscarries in the last three months of pregnancy, or has a stillborn baby: after 12 months’ service she has 6 weeks from that day, of the 14 Time shows (s.41).",
    "Has her baby after the expected date: she keeps at least 6 weeks after the birth. Add any weeks she’s short of with an Adjustment to her Maternity leave.",
  ],
};
