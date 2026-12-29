import { annualLeave, weeksForABirth } from "../pakistani-settings.ts";
import {
  leavesWithDays,
  wholeEachYear,
  yearsDaysCut,
} from "../region-settings.ts";
import type { RegionTemplate } from "../template.ts";

/** The day each source here was opened. */
const checked = "2026-12-29";

/** What Balochistan’s law adds to Pakistan’s. */
export const balochistan: RegionTemplate = {
  country: "PK",
  region: "PK-BA",
  version: 1,
  lawAsOf: "2027-01-01",
  grade: "workaround",
  setup: {
    leaveYear: null,
    holidays: null,
    timesheet: null,
    entries: {
      annual: annualLeave(20, 40),
      sickness: wholeEachYear({
        unit: "days",
        allowance: 20,
        waitingPeriod: "none",
      }),
      maternity: weeksForABirth(14),
      paternity: "none",
      bereavement: "none",
      marriage: "none",
    },
  },
  about: {
    annual:
      "20 calendar days in factories and offices of 10 or more, after 12 months’ service, and 60 may build up in all. Weekly days off count. Shops owe 14, with 30 in all.",
    sickness:
      "20 days a year on full pay in factories and offices of 10 or more, with a doctor’s certificate. Shops owe 8. The law says only “days”: they’re Working days here, which never give less.",
    maternity:
      "14 weeks, 6 before the birth and 8 after, after four months’ service.",
  },
  sources: [
    {
      url: "https://clr.org.pk/Labour-Laws/Balochistan/Balochistan-Factories-Act-2021-Act-No-XIXof-2021.pdf",
      what: "Balochistan Factories Act 2021, ss.75 to 83: the Centre for Labour Research’s copy",
      kind: "statute",
      checked,
    },
    {
      url: "https://clr.org.pk/Labour-Laws/Balochistan/Balochistan-Shops-and-Establishments-Act-2021.pdf",
      what: "Balochistan Shops and Establishments Act 2021, ss.14 to 18",
      kind: "statute",
      checked,
    },
    {
      url: "https://clr.org.pk/Labour-Laws/Balochistan/Balochistan-Industrial-and-Commercial-Employment-Act-2021.pdf",
      what: "Balochistan Industrial and Commercial Employment Act 2021, on offices of 10 or more",
      kind: "statute",
      checked,
    },
    {
      url: "https://clr.org.pk/Labour-Laws/Balochistan/Balochistan-Maternity-Benifits-Act-2022.pdf",
      what: "Balochistan Maternity Benefits Act 2022, ss.1 to 4, 19",
      kind: "statute",
      checked,
    },
  ],
  cannotHold: [
    "Factories and offices of 10 or more owe 20 days of Annual leave and 20 of Sickness, and shops 14 and 8. A Policy can’t tell them apart, so everyone has 20 of each here.",
    "That offices have the factories’ leave is our reading of two Acts together.",
    "Whether the 14 weeks reach a small shop is less clear. They’re here for everyone.",
    "A year’s Annual leave is earned in the year before it. Time still cuts it to a share for someone who leaves part-way through the year they take it in.",
    yearsDaysCut("Sickness"),
    "Casual leave is 15 days a year in factories, and 10 in shops. It isn’t one of the six Types a template sets.",
    "The rest of Pakistan’s own template still holds here, with what it asks for each Worker.",
  ],
  forEachWorker: [
    "Leaves part-way through a Leave year, after their first 12 months: give them the whole of that year’s Annual leave, not a share, with an Adjustment.",
    leavesWithDays("Sickness"),
    "Has a miscarriage, or complications that endanger her or the child: the law gives 4 weeks more, so add them to her Maternity leave with an Adjustment.",
  ],
};
