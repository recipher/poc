import type { CountryTemplate } from "../template.ts";

const checked = "2026-12-30";

export const bahamas: CountryTemplate = {
  country: "BS",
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
          allowance: 10,
          steps: {
            countFrom: "reachedIn",
            list: [{ months: 72, allowance: 15 }],
          },
          proRate: true,
          scalesUp: true,
          accrual: "monthly",
          canBeTaken: "nextYear",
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
          allowance: 5,
          proRate: true,
          scalesUp: true,
          wholeFirstYear: true,
          wholeLastYearFrom: "first",
          accrual: "upfront",
          waitingPeriod: {
            length: 6,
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
          allowance: 12,
          allowanceForSeveral: null,
          window: {
            opensWeeksBefore: 12,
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
          allowance: 1,
          allowanceForSeveral: null,
          window: { opensWeeksBefore: 0, closes: { count: 1, unit: "years" } },
          mostBlocks: 1,
        },
      },
      bereavement: {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "leaveYear",
          unit: "days",
          allowance: 5,
          proRate: true,
          scalesUp: true,
          wholeFirstYear: true,
          wholeLastYearFrom: "first",
          accrual: "upfront",
          waitingPeriod: {
            length: 6,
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
      marriage: "none",
    },
  },
  about: {
    annual:
      "Two weeks after each 12 months’ employment (s.12), with pay for three once someone has worked 7 years (s.13). The Step comes in the seventh Leave year, for leave taken in the eighth. Someone who leaves after 90 days is owed a share for the year they’re in (s.15).",
    sickness:
      "One week a year with pay, after 6 months (s.11). It doesn’t carry over. A medical certificate is needed, except for the first day.",
    maternity:
      "At least 12 weeks: at least one before the due date, and at least 8 after the birth (s.18). The Act asks for 12 months’ employment first (s.17). Here nobody has to wait.",
    paternity:
      "Family leave: one unpaid week a year after the birth of a child (s.20). The Act doesn’t say how soon after, so the Window is a year. It asks for 6 months’ employment first. Here nobody has to wait.",
    bereavement:
      "Family leave: one unpaid week a year, after 6 months, for the death or the illness of a child, spouse or parent (s.20). Don’t add a second Type for the illness.",
  },
  sources: [
    {
      url: "https://oig.cepal.org/sites/default/files/2025-07/bh_employment.pdf",
      what: "Employment Act, Ch. 321A, in the official edition revised to 2017, on a United Nations site: ss. 3, 11 to 20 and 25",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.bhahotels.com/wp-content/uploads/2009/06/provisions-of-the-employment-act-2001.pdf",
      what: "The Hotel Association’s summary of the Act: 3 weeks’ vacation leave from 7 years, and a week’s pay, not always leave, after 6 months",
      kind: "secondary",
      checked,
    },
    {
      url: "https://delaneypartners.com/2014/02/does-a-3-weeks-vacation-entitlement-cost-employer-4-weeks-pay/",
      what: "Delaney Partners, 2014: 3 weeks’ vacation over 7 years, and a week as five Working days",
      kind: "secondary",
      checked,
    },
    {
      url: "https://opm.gov.bs/speech-from-the-throne-delivered-at-the-state-opening-of-parliament-2026/",
      what: "Speech from the Throne, 2026: the government means to introduce an Employment Bill",
      kind: "official",
      checked,
    },
    {
      url: "https://znsbahamas.com/new-employment-and-industrial-relations-acts-are-nearing-completion/",
      what: "ZNS, 2026: a new Employment Act still being drafted",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    "Family leave is one week a year in all, for a birth, a death or an illness. Time can’t share one amount between Types, so Paternity leave and Bereavement leave each have it.",
    "The Act gives 3 weeks’ pay after 7 years, but its section on the leave itself says only “at least two weeks”. The Hotel Association and a law firm read it as 3 weeks’ leave, so 3 weeks are given here.",
    "Someone employed for 6 months but less than a year is owed a week’s pay (s.13). The Hotel Association reads that as pay, not leave. Here everyone earns leave from the start.",
    "The law limits Maternity pay, not the leave, to once every 3 years. Time holds no pay.",
    "The Act’s text was read in an edition of 2017. No later change to its leave was found.",
    "A new Employment Bill, with longer Maternity leave and Paternity leave, was still to be introduced in 2026. No sign was found that it’s law.",
    "The Act doesn’t cover the police, the defence force and other disciplined forces (s.3).",
  ],
  forEachWorker: [
    "Has her baby after the due date: add the days it was late to her Maternity leave with an Adjustment.",
    "Starts Maternity leave more than 4 weeks before the birth: she keeps at least 8 weeks after it. Add any days she’s short of with an Adjustment that also makes its Window close later.",
    "Is ill because of the birth: add up to 6 weeks, unpaid, as a doctor recommends, with an Adjustment that also makes the Window of her Maternity leave close later (s.19).",
    "Is a mother who asks for family leave after the birth: add an unpaid week to her Maternity leave with an Adjustment that also makes its Window close later (s.20).",
  ],
};
