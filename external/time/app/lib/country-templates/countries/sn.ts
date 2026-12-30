import type { CountryTemplate } from "../template.ts";

const checked = "2026-12-30";

export const senegal: CountryTemplate = {
  country: "SN",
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
          allowance: 24,
          steps: {
            countFrom: "reachedIn",
            list: [
              { months: 108, allowance: 25 },
              { months: 168, allowance: 26 },
              { months: 228, allowance: 27 },
              { months: 288, allowance: 31 },
            ],
          },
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
        counting: { per: "none", unit: "days" },
      },
      maternity: {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "arrival",
          unit: "weeks",
          allowance: 18,
          allowanceForSeveral: 21,
          window: { opensWeeksBefore: 9, closes: { count: 21, unit: "weeks" } },
          mostBlocks: 1,
        },
      },
      paternity: {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "arrival",
          unit: "days",
          allowance: 1,
          allowanceForSeveral: null,
          window: { opensWeeksBefore: 0, closes: { count: 1, unit: "months" } },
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
          gives: {
            cases: [
              {
                name: "Death of a spouse, child or grandchild",
                allowance: 4,
                deadline: null,
                mostBlocks: 1,
              },
              {
                name: "Death of a parent, grandparent, brother, sister or parent-in-law",
                allowance: 2,
                deadline: null,
                mostBlocks: 1,
              },
            ],
          },
        },
      },
      marriage: {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "occasion",
          unit: "days",
          proRate: false,
          gives: {
            cases: [
              {
                name: "Their own marriage",
                allowance: 3,
                deadline: null,
                mostBlocks: 1,
              },
              {
                name: "Marriage of a child, brother or sister",
                allowance: 1,
                deadline: null,
                mostBlocks: 1,
              },
            ],
          },
        },
      },
    },
  },
  about: {
    annual:
      "2 “jours ouvrables” a month (art. 249), counted Monday to Saturday, so that a full week of leave uses 6. The Code leaves more for long service to agreements. The national interprofessional agreement of 2019 gives 1, 2, 3 and 7 days more after 10, 15, 20 and 25 years (art. 70). They start here in the Leave year that ends with those years, as its leave is taken after it. The right to take leave comes after 12 months’ service (art. 248). Someone who leaves earlier is paid for their share (art. 255).",
    sickness:
      "Recorded and not counted: the Code sets no days of leave. A certified illness suspends the contract for up to 6 months, and longer until it’s ended (art. 114).",
    maternity:
      "18 weeks, 12 of them after the birth (art. 277), up from 14 in the Code of 1997. With two or more babies, 3 weeks more. The Window opens earlier and closes later than the Code’s dates, for an early birth or illness.",
    paternity:
      "One day for the birth of a child, by the national agreement (art. 27). The Code names no paternity leave. The Window here is a wide one, as the agreement sets no dates.",
    bereavement:
      "By the national agreement (art. 27): 4 days for a spouse or direct descendant, 2 for a direct ascendant, brother, sister or parent-in-law. It doesn’t say what kind of days: they’re Working days here.",
    marriage:
      "By the national agreement (art. 27). It doesn’t say what kind of days: they’re Working days here.",
  },
  sources: [
    {
      url: "https://www.vie-publique.sn/docs/56984d14-34a4-459e-8820-dbca07d9393c/JO-7931-du-17-septembre-2026.pdf",
      what: "Labour Code, Law 2026-18 of 3 September 2026, in the Official Journal of 17 September 2026, in French: arts. 81, 82, 114, 248 to 256, 276 to 280 and 459 to 462",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.vie-publique.sn/docs/d3791b1c-6f58-4f47-ac85-4823663f264b/JO-7414-du-10-avril-2021.pdf",
      what: "Official Journal of 10 April 2021: the national interprofessional agreement of 30 December 2019, and the minister’s notice that an order will make it binding on all",
      kind: "statute",
      checked,
    },
    {
      url: "https://wageindicator.org/fr-sn/travail-au-senegal/convention-collective/convention-collective-nationale-interprofessionnelle---2019",
      what: "The agreement of 2019, a copy in French: arts. 27, 69 to 71 and 86",
      kind: "secondary",
      checked,
    },
    {
      url: "https://votresalaire.org/senegal/droit-du-travail/conventions-collectives-base-de-donnees/convention-collective-nationale-interprofessionnelle-du-s-n-gal",
      what: "The agreement of 1982, a copy in French, with Order 3105 of 21 March 1983 making it binding on every employer in its scope: arts. 18 and on paid leave",
      kind: "secondary",
      checked,
    },
    {
      url: "https://senlocal.com/blog/permission-absence-mariage-naissance-deces-senegal",
      what: "A guide of late 2026: days for family events by the agreement of 2019, and no paternity leave found in the new Code",
      kind: "secondary",
      checked,
    },
    {
      url: "https://africapaierh.com/juridique/les-conges-payes-au-senegal/",
      what: "A payroll site, updated in December 2026: the same days for long service by the agreement of 2019, beside the new Code",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    "The days for a birth, a marriage, a death and long service come from the national agreement, not the Code. An order of 1983 made the agreement of 1982 binding on every private employer, and the Code of 2026 keeps such orders in force. In 2021 the minister gave notice of an order for the agreement of 2019, but that order wasn’t found.",
    "The agreement of 1982 gives the same days for these events. After 25 years’ service it gives 6 more days of Annual leave, where this Policy gives the 7 of 2019.",
    "The leave for family events starts after 6 months with the employer and is at most 15 days a year in all, by the agreement. Here each event has its own days, from the first day of work. The Code keeps only 10 a year from being taken off Annual leave (art. 251).",
    "A baptism and a first communion give a day each, and a spouse’s or child’s stay in hospital 2. They aren’t in this Policy: give them a Type of their own.",
    "Leave may be put off by agreement until there are 2 years’ service to take it for, but 6 days must be taken each year (art. 248). Time doesn’t ask for the 6. Here leave never lapses, though on leaving the Code only has the last 2 years’ paid (art. 255).",
    "The order of 1983 leaves out the state’s own staff and those of public bodies.",
    "Up to 15 days a year of unpaid leave for training or union congresses, and an hour a day to breastfeed for 20 months, aren’t here.",
  ],
  forEachWorker: [
    "Is a mother with children under 14: add a day of Annual leave with a Yearly addition for each child on the civil register (art. 249). Its last Leave year is the one in which that child turns 14. For a child born since the last Leave year ended, also add the day to the leave she takes this year with an Adjustment.",
    "Is a mother with four or more dependent children, or is under 21: the agreement gives her 2 days, not 1, for each child under 18 from the fourth, or for every one while she’s under 21 (art. 70). Add what’s missing with a Yearly addition of its own. Its last Leave year is the one in which that child turns 18, or she turns 21 for the first three. While the child is under 14, it’s 1 day on top of the Code’s. From then on it’s 2.",
    "Is under 18: add 12 days of Annual leave with a Yearly addition, for the Code’s extra day a month for young Workers. Its last Leave year is the one in which they turn 18.",
    "Lives where they work as a guard and must be there 24 hours a day: add 12 days of Annual leave with a Yearly addition, for the agreement’s 2 more weeks.",
    "Lives abroad and was recruited there to work in Senegal: the agreement gives 5 days a month. Add 36 days of Annual leave with a Yearly addition, less any days for long service.",
    "Has their weekly rest on another day than Sunday: put them on a Policy of their own that inherits from this one, with that day as the rest day.",
    "Is ill from the pregnancy or birth, or has a baby whose health needs it: add 3 weeks to her Maternity leave with an Adjustment. With two or more babies she has them already.",
    "Has her baby more than 6 weeks early: she’s due 12 weeks after the birth, and as many days as it came early (art. 277). Add any she’s short of with an Adjustment that also makes the Window close later.",
    "Has her baby after the due date: she keeps the whole 12 weeks after the birth. Add any she’s short of with an Adjustment.",
  ],
};
