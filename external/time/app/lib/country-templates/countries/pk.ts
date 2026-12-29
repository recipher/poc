import { annualLeave, weeksForABirth } from "../pakistani-settings.ts";
import { leavesWithDays, yearsDaysCut } from "../region-settings.ts";
import { wholeEachYear } from "../region-settings.ts";
import type { CountryTemplate } from "../template.ts";

/** The day each source here was opened. */
const checked = "2026-12-29";

/** What the law of every Region of Pakistan gives. Some give more, by templates of their own. */
export const pakistan: CountryTemplate = {
  country: "PK",
  version: 2,
  lawAsOf: "2027-01-01",
  grade: "workaround",
  setup: {
    leaveYear: { from: "startDate", months: 0 },
    holidays: { kind: "fixed" },
    timesheet: null,
    entries: {
      annual: annualLeave(14, 14),
      sickness: wholeEachYear({
        unit: "days",
        allowance: 8,
        waitingPeriod: "none",
        // Shops let 16 build up in all.
        carryOver: {
          tiers: [{ cap: 8, expiryMonths: null }],
          deficitCarries: false,
          protectedBy: [],
        },
      }),
      maternity: weeksForABirth(12),
      paternity: "none",
      bereavement: "none",
      marriage: "none",
    },
  },
  about: {
    annual:
      "14 calendar days, after 12 months’ service. Weekly days off count. Only Punjab’s Labour Code says Holidays don’t, and here they don’t for anyone. Up to 14 carry over, as in factories.",
    sickness:
      "8 days a year on full pay, as shops owe, and up to 8 carry over. Factories and larger offices owe 16, most at half pay. The law says only “days”: they’re Working days here, which never give less.",
    maternity:
      "12 weeks, 6 before the birth and 6 after, after four months’ service in most Regions.",
  },
  sources: [
    {
      url: "https://clr.org.pk/Labour-Laws/Punjab/Punjab%20Factories%20Act%201934.pdf",
      what: "Factories Act 1934, ss.49-A to 49-H: the Centre for Labour Research’s copy",
      kind: "statute",
      checked,
    },
    {
      url: "https://clr.org.pk/Labour-Laws/Punjab/Punjab%20Shops%20and%20Establishments%20Ordinance,%201969.pdf",
      what: "Shops and Establishments Ordinance 1969, ss.14 to 18: the same body’s copy",
      kind: "statute",
      checked,
    },
    {
      url: "https://clr.org.pk/Labour-Laws/Punjab/Punjab%20Industrial%20and%20Commercial%20Employment%20(Standing%20Orders)%20Ordinance,%201968.pdf",
      what: "Standing Orders Ordinance 1968: larger offices have the factories’ leave",
      kind: "statute",
      checked,
    },
    {
      url: "https://khalidzafar.com/wp-content/files_mf/1530870923WestPakistanMaternityBenefitOrdinance1958.pdf",
      what: "Maternity Benefit Ordinance 1958, ss.1, 4: a law firm’s copy",
      kind: "statute",
      checked,
    },
    {
      url: "https://law.gok.pk/wp-content/uploads/2023/05/The-Azad-Jammu-And-Kashmir-Shops-And-Establishments-Act-1975-ACT-XIII-OF-1975.pdf",
      what: "Azad Jammu and Kashmir’s Shops and Establishments Act 1975: the same leave",
      kind: "statute",
      checked,
    },
    {
      url: "https://clr.org.pk/Labour-Laws/Khyber-Pakhtunkhwa/Khyber%20Pakhtunkhwa%20Shops%20&%20Establishments%20Act%202015.pdf",
      what: "Khyber Pakhtunkhwa’s Shops and Establishments Act 2015: the same",
      kind: "statute",
      checked,
    },
    {
      url: "https://clr.org.pk/Labour-Laws/Balochistan/Balochistan-Shops-and-Establishments-Act-2021.pdf",
      what: "Balochistan’s Shops and Establishments Act 2021: the same",
      kind: "statute",
      checked,
    },
    {
      url: "https://clr.org.pk/Labour-Laws/Sindh/Sindh%20Shops%20and%20Commercial%20Estalishment%20Act%202015.pdf",
      what: "Sindh’s Shops and Commercial Establishment Act 2015: the same",
      kind: "statute",
      checked,
    },
    {
      url: "https://na.gov.pk/uploads/documents/64b10b71ea5b7_929.pdf",
      what: "Maternity and Paternity Leave Act 2023, ss.1 to 4: whom it covers",
      kind: "statute",
      checked,
    },
  ],
  cannotHold: [
    "Factories and larger offices owe 16 days of Sickness a year, most at half pay, and shops 8 at full pay. A Policy can’t tell them apart, so everyone has 8 here and the rest is for each Worker, below.",
    "These are what every Region’s law gives. A Worker with no Region, or in one with no Policy, has only these, though Punjab, Sindh, Balochistan and Islamabad may owe more. Adopt their templates with this one, and give each Worker their Region.",
    "Version 1 gave everyone the highest of any Region: 18 days of Annual leave, 16 of Sickness, 180 of Maternity leave and 30 of Paternity leave. A Policy moved to this one gives less until its Regions have Policies.",
    "No law giving maternity leave was found in force in Gilgit-Baltistan. The 12 weeks are here for it all the same.",
    "Larger offices, of 20 or more, or 10 or more in Sindh, Khyber Pakhtunkhwa and Balochistan, have the factories’ leave. For most smaller ones no law on annual or sick leave was found.",
    "Casual leave, 10 days a year, and a widow’s leave aren’t here: give each a Type of its own.",
    "A year’s Annual leave is earned in the year before it. Time still cuts it to a share for someone who leaves part-way through the year they take it in.",
    yearsDaysCut("Sickness"),
  ],
  forEachWorker: [
    "Works in a factory, or in an office of 20 or more, or 10 or more in Sindh, Khyber Pakhtunkhwa and Balochistan: add 8 days to their Sickness each Leave year with an Adjustment. Balochistan’s template has them already.",
    "Works in a shop and has over 14 days of Annual leave unused: the law lets 30 build up in all, so add up to 2 of what the cap cuts off with an Adjustment.",
    "Works for a body, public or private, under the Federal Government’s administrative control, in any Region: the federal Act of 2023 gives 180 days of maternity leave for a first birth and 30 of paternity leave. Put them in an Account whose Policy sets both as Islamabad’s template does.",
    "Was off sick this calendar year in a Leave year that runs past 31 December: on 1 January add those days back to their Sickness with an Adjustment, as the law’s year starts again then.",
    "Leaves part-way through a Leave year, after their first 12 months: give them the whole of that year’s Annual leave, not a share, with an Adjustment.",
    leavesWithDays("Sickness"),
  ],
};
