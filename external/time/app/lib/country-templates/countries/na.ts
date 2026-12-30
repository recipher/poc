import type { CountryTemplate } from "../template.ts";

const checked = "2026-12-30";

export const namibia: CountryTemplate = {
  country: "NA",
  version: 1,
  lawAsOf: "2027-01-01",
  grade: "workaround",
  setup: {
    leaveYear: {
      from: "startDate",
      months: 0,
    },
    holidays: {
      kind: "fixed",
    },
    timesheet: null,
    entries: {
      annual: {
        approval: true,
        backdating: "none",
        counting: {
          per: "leaveYear",
          unit: "days",
          allowance: 20,
          proRate: true,
          scalesUp: true,
          accrual: "monthly",
          waitingPeriod: "none",
          carryOver: {
            tiers: [
              {
                cap: "unlimited",
                expiryMonths: null,
              },
            ],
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
          proRate: true,
          scalesUp: true,
          wholeFirstYear: true,
          wholeLastYearFrom: "first",
          accrual: "upfront",
          waitingPeriod: "none",
          carryOver: {
            tiers: [
              {
                cap: null,
                expiryMonths: null,
              },
            ],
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
          allowance: 84,
          allowanceForSeveral: null,
          window: {
            opensWeeksBefore: 6,
            closes: {
              count: 13,
              unit: "weeks",
            },
          },
          mostBlocks: 1,
        },
      },
      paternity: "none",
      bereavement: {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "leaveYear",
          unit: "days",
          allowance: 5,
          proRate: false,
          wholeFirstYear: true,
          wholeLastYearFrom: "first",
          accrual: "upfront",
          waitingPeriod: "none",
          carryOver: {
            tiers: [
              {
                cap: null,
                expiryMonths: null,
              },
            ],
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
      "Four weeks in a row: 20 Working days on a five-day week, 24 on six, and 4 for each day worked a week below that (s.23). A Holiday on a Working day inside it gives a day back.",
    sickness:
      "The law gives 30 Working days, or 36 on a six-day week, for each 36 months (ss.8 and 24). Here they come every year, so nobody has fewer than the law still owes.",
    maternity:
      "12 weeks, after 6 months’ service: 4 before the expected date and 8 after the birth, with any of the 4 not used added after it (s.26).",
    bereavement:
      "Compassionate leave: one amount of 5 Working days on full pay in each 12 months, for a death or a serious illness in the family (s.25). It’s for a child, spouse, parent, grandparent, brother, sister or parent-in-law. Don’t add a second Type for illness in the family.",
  },
  sources: [
    {
      url: "https://faolex.fao.org/docs/pdf/nam210939.pdf",
      what: "Labour Act 11 of 2007, an annotated edition with Act 2 of 2012, in FAOLEX: ss.8, 23 to 27 and 37",
      kind: "statute",
      checked,
    },
    {
      url: "https://ejustice.jud.na/High%20Court/LegislationAndDirectives/Acts/Labour%20Act%2011%20of%202007.pdf",
      what: "Labour Act 11 of 2007, on the judiciary’s site, as published in the Gazette of 31 December 2007: ss.2, 8, 9, 23 to 27 and 37",
      kind: "statute",
      checked: checked,
    },
    {
      url: "https://wageindicator.org/en-na/work-in-namibia/labour-law/annual-leave-and-holidays",
      what: "WageIndicator, April 2026: Annual leave unchanged",
      kind: "secondary",
      checked: checked,
    },
    {
      url: "https://wageindicator.org/en-na/work-in-namibia/labour-law/sick-leave",
      what: "WageIndicator, April 2026: 30 or 36 days in 36 months",
      kind: "secondary",
      checked: checked,
    },
    {
      url: "https://wageindicator.org/en-na/work-in-namibia/labour-law/maternity-and-work",
      what: "WageIndicator, April 2026: 12 weeks, and more for complications",
      kind: "secondary",
      checked: checked,
    },
    {
      url: "https://neweralive.na/n20-000-maternity-benefit-not-for-everyone-ar-activists-push-paternity-revolution/",
      what: "New Era, September 2026: the labour minister says the law gives no paternity leave",
      kind: "secondary",
      checked: checked,
    },
    {
      url: "https://www.namibian.com.na/paternity-leave-to-be-introduced-into-labour-act/",
      what: "The Namibian, November 2023: the Cabinet wants paternity leave and 14 weeks of maternity leave in the Act",
      kind: "secondary",
      checked: checked,
    },
  ],
  cannotHold: [
    "Sick leave runs over 36 months, longer than Time can count. Here someone could have 90 days in that time, not 30.",
    "In the first year the law gives 1 day of sick leave for every 26 worked. Here all 30 come at once.",
    "Annual leave must be taken within 4 months of the year’s end, or 6 if the Worker agrees in writing (s.23(5)). Time doesn’t check that, and never lets it lapse.",
    "The law owes the current year’s share of Annual leave to most leavers, but not to someone who goes without notice or good cause (s.37). Here everyone has it.",
    "Maternity leave needs 6 months’ service. Time doesn’t check that.",
    "The law gives no paternity leave. In 2023 the Cabinet asked for it, and for 14 weeks of maternity leave, to be put in the Act. No law doing so was found.",
    "The Act was read with its changes to 2012, in an edition of 2022. That these sections haven’t changed since rests on searches and WageIndicator’s pages of April 2026.",
    "Wage orders for single industries, such as domestic and farm work, may set other terms. They couldn’t be opened.",
  ],
  forEachWorker: [
    "Took Sickness earlier in the same 36 months: to hold them to the law’s 30 or 36 days, take what they used off each new Leave year with a negative Adjustment. Without it they only have more.",
    "Has her baby after the expected date: she still has 8 weeks after the birth. Add the days the baby was late to her Maternity leave with an Adjustment.",
    "Has complications from the pregnancy or birth, or a baby who does, by a doctor’s certificate: she’s due up to a month more, or the sick leave she has left if that’s longer (s.27). Add those days to her Maternity leave with an Adjustment that also makes its Window longer.",
    "Was given occasional leave on full pay, at their own request: the employer may take those days off their Annual leave (s.23(4)). Use a negative Adjustment.",
  ],
};
