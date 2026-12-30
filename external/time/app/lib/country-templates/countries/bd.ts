import type { CountryTemplate } from "../template.ts";

const checked = "2026-12-28";

/** Bangladesh’s statutory minimum, by the Labour Act 2006. */
export const bangladesh: CountryTemplate = {
  country: "BD",
  version: 3,
  lawAsOf: "2027-01-01",
  grade: "workaround",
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
          allowance: 18,
          wholeFirstYear: false,
          wholeLastYearFrom: "first",
          accrual: "upfront",
          waitingPeriod: {
            length: 12,
            unit: "months",
            variant: "nothingUntilEnd",
          },
          carryOver: {
            tiers: [{ cap: 60, expiryMonths: null }],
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
          allowance: 14,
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
      maternity: {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "arrival",
          unit: "calendarDays",
          allowance: 120,
          allowanceForSeveral: null,
          window: { opensWeeksBefore: 9, closes: { count: 18, unit: "weeks" } },
          mostBlocks: null,
        },
      },
      paternity: "none",
      bereavement: "none",
      marriage: "none",
    },
  },
  about: {
    annual:
      "A day for every 18 worked in the 12 months before, in shops, offices, factories and road transport. 18 is the most that can come to. Weekly days off and Holidays inside the leave count (s.117).",
    sickness:
      "The law says only “days”: they’re Working days here, which never give less. 14 a calendar year, with none carried over (s.116).",
    maternity: "60 days before the expected date and 60 after.",
  },
  sources: [
    {
      url: "http://bdlaws.minlaw.gov.bd/act-details-952.html",
      what: "Labour Act 2006, consolidated to Act 43 of 2026, in Bangla: ss.46, 47 and 115 to 118",
      kind: "statute",
      checked,
    },
    {
      url: "https://mihcm.com/resources/blog/the-bangladesh-labour-amendment-act-2026-what-changed-and-what-hr-must-do-now/",
      what: "The Labour (Amendment) Act 2026, in force from 10 April 2026",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    "Annual leave is earned by days worked. Everyone has a flat 18 here, the most the rate gives.",
    "Annual leave stops being earned at a balance of 40 days in factories and road transport, and 60 in shops, offices and tea. Here up to 60 carry over and the year’s 18 come on top.",
    "Casual leave, 10 days a calendar year with none carried over, isn’t here: give it a Type of its own.",
    "The date the 2026 Act came into force rests on a secondary source.",
  ],
  forEachWorker: [
    "Works on a newspaper: a day comes for every 11 worked, so add 11 days of Annual leave with a Yearly addition.",
    "Is under 18 in a factory or shop: a day comes for every 14 worked, so add 5 days of Annual leave with a Yearly addition. Its last Leave year is the one in which they turn 18.",
    "Has Annual leave refused with over 60 days unused: add what the cap cuts off with an Adjustment, as refused leave is kept.",
    "Was off sick this calendar year in a Leave year that runs past 31 December: on 1 January add those days back to their Sickness with an Adjustment, as the law’s year starts again then.",
  ],
};
