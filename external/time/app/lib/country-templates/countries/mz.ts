import type { CountryTemplate } from "../template.ts";

const checked = "2026-12-30";

/** Mozambique’s statutory minimum, by the Labour Law of 2023. */
export const mozambique: CountryTemplate = {
  country: "MZ",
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
          dayCount: { days: "exceptHolidays" },
          allowance: 12,
          steps: {
            countFrom: "reachedIn",
            list: [{ months: 12, allowance: 30 }],
          },
          wholeFirstYear: false,
          wholeLastYearFrom: "first",
          accrual: "upfront",
          waitingPeriod: "none",
          carryOver: {
            tiers: [{ cap: "unlimited", expiryMonths: 12 }],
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
          allowance: 90,
          allowanceForSeveral: null,
          window: { opensWeeksBefore: 3, closes: { count: 14, unit: "weeks" } },
          mostBlocks: 1,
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
                name: "Death of a partner, parent, child, sibling, grandparent or grandchild",
                allowance: 5,
                deadline: null,
                mostBlocks: null,
              },
              {
                name: "Death of a step-parent, stepchild, parent-in-law or child-in-law",
                allowance: 5,
                deadline: null,
                mostBlocks: null,
              },
              {
                name: "Death of an uncle, aunt, cousin, nephew, niece or sibling-in-law",
                allowance: 2,
                deadline: null,
                mostBlocks: null,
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
          gives: { allowance: 5, deadline: null, mostBlocks: null },
        },
      },
    },
  },
  about: {
    annual:
      "12 days in the first year of work and 30 in each one after it, in calendar days (art. 108). Holidays inside the leave don’t count (art. 111). It may be taken in its own year or the next (art. 107).",
    sickness:
      "Recorded and not counted: the law sets no limit on justified absence for illness (art. 112). After 15 days in a row the employer may send the Worker to the health board (art. 113).",
    maternity:
      "90 days in a row, which may start 20 days before the expected date (art. 14). It’s the same for a premature baby or a stillbirth.",
    paternity:
      "Seven days from the day after the birth (art. 15). The law doesn’t say which days count, so here they’re Working days, the reading that gives more.",
    bereavement:
      "Justified absence (art. 112). The law lists grandchildren under both 5 days and 2, so here they have 5. It doesn’t say which days count, so here they’re Working days.",
    marriage:
      "Justified absence for their own marriage (art. 112). The law doesn’t say which days count, so here they’re Working days.",
  },
  sources: [
    {
      url: "https://faolex.fao.org/docs/pdf/moz221728.pdf",
      what: "Law 13/2023, the Official Gazette of 25 August 2023 in Portuguese, on FAOLEX: arts. 2, 3, 12 to 15, 107 to 116 and 270 to 274",
      kind: "statute",
      checked,
    },
    {
      url: "https://wageindicator.org/pt-mz/trabalho-em-mocambique/lei-do-trabalho/responsabilidades-familiares",
      what: "WageIndicator: seven days’ paternity leave, by the law of 2023",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    "The law gives paternity leave once in 18 months (art. 15). Time gives it for each Arrival.",
    "By written agreement, up to 15 days a year may be saved for longer, until 60 have built up (art. 110). Here all unused leave carries over for 12 months only, so 60 days is the most anyone can have.",
    "The law says nothing of a share for someone who leaves, so here a leaver has the whole year’s leave.",
    "Domestic work, mining, oil, fishing, seafaring, port, farm and private security work have rules of their own (art. 3). They aren’t in this Policy.",
    "Time off to care for a sick relative, or to stay with a child in hospital, is justified absence without a figure (art. 112). Give it a Type of its own.",
    "The hour a day to breastfeed, for up to a year after maternity leave, isn’t in this Policy (art. 13).",
    "Unpaid leave is the employer’s choice, so it isn’t in this Policy (art. 116).",
  ],
  forEachWorker: [
    "Has a fixed-term contract of 3 months to a year: the law gives one day for each month worked, less than the 12 days Time shows (art. 108).",
    "Agrees in writing to save leave for longer: once it lapses, give back up to 15 days for that Leave year with an Adjustment.",
    "Couldn’t take leave because of the employer, and it lapsed: give it back with an Adjustment (art. 110).",
    "Is in hospital during her maternity leave, or her baby is: the 90 days stop meanwhile. Add those days with an Adjustment that also makes the Window close later (art. 14).",
    "Loses the baby’s mother, or she can’t care for the baby, as a health authority confirms: he has 60 days. Add 53 days to his Paternity leave with an Adjustment that also makes its Window close later (art. 15).",
    "Is told by a doctor to stay off work before the birth: record it as Sickness. It doesn’t use her Maternity leave (art. 14).",
  ],
};
