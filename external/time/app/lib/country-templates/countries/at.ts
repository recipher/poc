import type { CountryTemplate } from "../template.ts";

const checked = "2026-12-28";

export const austria: CountryTemplate = {
  country: "AT",
  version: 2,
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
          allowance: 25,
          steps: {
            countFrom: "reachedIn",
            list: [{ months: 300, allowance: 30 }],
          },
          proRate: true,
          scalesUp: true,
          wholeFirstYear: false,
          accrual: "upfront",
          waitingPeriod: "none",
          carryOver: {
            tiers: [{ cap: "unlimited", expiryMonths: 24 }],
            deficitCarries: false,
            protectedBy: [
              { typeId: "maternity", expiryMonths: 60 },
              { typeId: "paternity", expiryMonths: 60 },
            ],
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
          allowance: 16,
          allowanceForSeveral: 20,
          window: { opensWeeksBefore: 8, closes: { count: 16, unit: "weeks" } },
          mostBlocks: null,
        },
      },
      paternity: {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "arrival",
          unit: "calendarDays",
          allowance: 31,
          allowanceForSeveral: null,
          window: { opensWeeksBefore: 0, closes: { count: 16, unit: "weeks" } },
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
          gives: { allowance: null, deadline: null, mostBlocks: null },
        },
      },
      marriage: {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "occasion",
          unit: "days",
          proRate: false,
          gives: { allowance: null, deadline: null, mostBlocks: null },
        },
      },
    },
  },
  about: {
    annual:
      "30 Werktage, Monday to Saturday, which is 25 days in a five-day week and 30 in a six-day one. 36, or 30 Working days, after 25 years.",
    sickness: "Recorded and not counted: the law limits the pay, not the days.",
    maternity:
      "8 weeks before the due date and 8 after the birth, or 12 after with two or more babies.",
    paternity:
      "One calendar month, the Papamonat, given here as the longest one, 31 days. For the other mother too.",
    bereavement:
      "The law gives a “relatively short time” without a figure. Collective agreements set the days.",
    marriage: "As for a death: no figure in the law.",
  },
  sources: [
    {
      url: "https://www.ris.bka.gv.at/GeltendeFassung.wxe?Abfrage=Bundesnormen&Gesetzesnummer=10008376",
      what: "Urlaubsgesetz, consolidated",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.jusline.at/gesetz/urlaubsg/paragraf/10",
      what: "Urlaubsgesetz § 10: pro-rata leave compensation on termination",
      kind: "statute",
      checked: "2026-12-31",
    },
    {
      url: "https://www.wko.at/service/arbeitsrecht-sozialrecht/Urlaubsanspruch.html",
      what: "30 or 36 Werktage, what each working week makes of them, and which service counts",
      kind: "official",
      checked,
    },
    {
      url: "https://www.jusline.at/gesetz/mschg/paragraf/3",
      what: "Mutterschutzgesetz § 3: 8 weeks before the birth",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.jusline.at/gesetz/mschg/paragraf/5",
      what: "Mutterschutzgesetz § 5: 8 or 12 weeks after, and up to 16",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.jusline.at/gesetz/vkg/paragraf/1a",
      what: "Väter-Karenzgesetz § 1a: a month within the mother’s protection period",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.wko.at/arbeitsrecht/papamonat",
      what: "The Papamonat, what a month is and the notice for it",
      kind: "official",
      checked,
    },
  ],
  cannotHold: [
    "Only part of the service with earlier employers, schooling and study counts towards the 25 years. Time has one Service date.",
    "In the first 6 months leave is earned in proportion. Here the whole year’s is there from the Start date.",
    "Parental leave (Karenz) isn’t in this Policy. Give it a Type of its own.",
    "The mother may not work in these weeks, so she can’t give them up. Time doesn’t say so.",
  ],
  forEachWorker: [
    "Has earlier service that counts towards the 25 years: set a Service date that adds just what the law counts.",
    "Has a premature baby or a caesarean: add 4 weeks to their Maternity leave with an Adjustment.",
    "Has their baby after the due date: add the days it was late, in whole weeks, to their Maternity leave with an Adjustment.",
    "Takes Karenz: make up the Annual leave that would lapse, for as long as the Karenz was, with an Adjustment.",
  ],
};
