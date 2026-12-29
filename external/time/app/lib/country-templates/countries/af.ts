import type { CountryTemplate } from "../template.ts";

/** The day each source here was opened. */
const checked = "2026-12-28";

/** Afghanistan’s statutory minimum, by the Labour Law of 2007 as others report it. */
export const afghanistan: CountryTemplate = {
  country: "AF",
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
          proRate: false,
          wholeFirstYear: false,
          accrual: "upfront",
          waitingPeriod: {
            length: 11,
            unit: "months",
            variant: "creditedAtEnd",
          },
          carryOver: {
            tiers: [
              {
                cap: "unlimited",
                expiryMonths: 12,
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
          per: "none",
          unit: "days",
        },
      },
      maternity: {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "arrival",
          unit: "calendarDays",
          allowance: 90,
          allowanceForSeveral: 105,
          window: {
            opensWeeksBefore: 5,
            closes: {
              count: 15,
              unit: "weeks",
            },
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
          allowance: 10,
          allowanceForSeveral: null,
          window: {
            opensWeeksBefore: 0,
            closes: {
              count: 1,
              unit: "years",
            },
          },
          mostBlocks: null,
        },
      },
      bereavement: {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "leaveYear",
          unit: "days",
          allowance: 10,
          proRate: false,
          wholeFirstYear: true,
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
      marriage: {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "occasion",
          unit: "days",
          proRate: false,
          gives: {
            allowance: 10,
            deadline: null,
            mostBlocks: 1,
          },
        },
      },
    },
  },
  about: {
    annual:
      "20 days once 11 months have been worked. They aren’t pro-rated for someone who works fewer days a week, as no rule for them was found.",
    sickness:
      "Recorded and not counted: the law is reported to give 20 paid days a year, and more on a medical certificate.",
    maternity:
      "A third before the birth and two thirds after. 15 days more for twins.",
    paternity:
      "The law’s urgent leave, which has 10 days a year for a birth, a death and a marriage together.",
    bereavement:
      "The law’s urgent leave, for a parent, partner, child, brother, sister, uncle, aunt or partner’s parent.",
    marriage: "The law’s urgent leave.",
  },
  sources: [
    {
      url: "https://wageindicator.org/fa-af/work-in-afghanistan/labour-law/annual-leave-and-holidays",
      what: "WageIndicator, in Persian: annual leave by arts. 42 to 50 of the Labour Law",
      kind: "secondary",
      checked,
    },
    {
      url: "https://wageindicator.org/fa-af/work-in-afghanistan/labour-law/family-responsibilities",
      what: "WageIndicator, in Persian: urgent leave by art. 51",
      kind: "secondary",
      checked,
    },
    {
      url: "https://wageindicator.org/fa-af/work-in-afghanistan/labour-law/maternity-and-work",
      what: "WageIndicator, in Persian: maternity leave by art. 55",
      kind: "secondary",
      checked,
    },
    {
      url: "https://vacationtracker.io/leave-laws/asia/afghanistan/",
      what: "Annual, sick, urgent and maternity leave",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    "Marriage, a death and a birth share 10 days a year. Here each Type has its own 10, which gives more than the law.",
    "The Labour Law’s own text couldn’t be opened, so every figure rests on others’ accounts of it. Nor could what the authorities apply since 2021 be confirmed. Have this reviewed first.",
    "That the 20 days are Working days is read from the higher amounts, which are given in working days.",
    "Urgent leave of over 3 days at a time needs the employer’s agreement.",
    "The law gives the year’s Bereavement leave whole. Time cuts it to a share for someone who leaves part-way through a Leave year.",
  ],
  forEachWorker: [
    "Is under 18: add 5 days of Annual leave each Leave year with an Adjustment.",
    "Works underground or in harmful conditions: add 10 days of Annual leave each Leave year with an Adjustment.",
    "Has a complicated birth: add 15 days to their Maternity leave with an Adjustment, for 105 in all.",
    "Goes on Hajj: the law gives up to 45 days, once. Record it under a Type of its own.",
    "Leaves part-way through a Leave year: give them the whole of that year’s Bereavement leave, not a share, with an Adjustment.",
  ],
};
