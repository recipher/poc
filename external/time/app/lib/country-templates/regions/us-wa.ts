import type { CountryTemplate } from "../template.ts";
import {
  cutForLeavers,
  givenAtOnce,
  hoursEachYear,
  leaving,
  otherLeaveNotChecked,
  replacesMedicalLeave,
  secondYear,
  seriouslyIll,
  weeksEachArrival,
} from "../us-state-leave.ts";

/** The day each source here was opened. */
const checked = "2026-12-28";

const law = "https://app.leg.wa.gov";

/** What Washington's law adds to the USA's. */
export const washington: CountryTemplate = {
  country: "US",
  region: "US-WA",
  version: 1,
  lawAsOf: "2027-01-01",
  grade: "workaround",
  setup: {
    leaveYear: null,
    holidays: null,
    timesheet: null,
    entries: {
      annual: "none",
      // An hour for every 40 worked, with no most in a year: 52 for 40 a week.
      // The 90th day itself is the first to take it.
      sickness: hoursEachYear(52, {
        wait: 89,
        carryOver: { cap: 40, expiryMonths: null },
      }),
      // Medical and family leave together, the most in 52 weeks.
      maternity: weeksEachArrival(18, 40),
      paternity: weeksEachArrival(12, 12),
      // Seven calendar days.
      bereavement: {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "occasion",
          unit: "weeks",
          proRate: false,
          gives: {
            cases: [
              {
                name: "Death of a child or family member",
                allowance: 1,
                deadline: { by: "finish", count: 1, unit: "years" },
                mostBlocks: null,
              },
            ],
          },
        },
      },
      marriage: "none",
    },
  },
  about: {
    sickness:
      "Paid sick leave, for their own health or their family’s: an hour for every 40 worked, with no most in a year, so 52 for someone on 40 a week. A joiner may use it from their 90th day, and up to 40 hours left at the end of a year carry over.",
    maternity:
      "Paid by the state’s insurance: 12 weeks of medical leave and 12 to bond, 16 a year at most together, and 2 more for a pregnancy that makes them unable to work. Everyone has the 18 here.",
    paternity:
      "Paid by the state’s insurance: 12 weeks to bond with a child, by birth, adoption or fostering.",
    bereavement:
      "Paid by the state’s insurance: seven calendar days after the death of a child they’d have had leave for the birth of or to bond with.",
  },
  sources: [
    {
      url: `${law}/RCW/default.aspx?cite=49.46.210`,
      what: "RCW 49.46.210: an hour of paid sick leave for every 40 worked, the 90th day, and 40 hours to carry over",
      kind: "statute",
      checked,
    },
    {
      url: `${law}/WAC/default.aspx?cite=296-128-730`,
      what: "WAC 296-128-730: hours given at once must come to what’s earned",
      kind: "statute",
      checked,
    },
    {
      url: `${law}/RCW/default.aspx?cite=50A.15.020`,
      what: "RCW 50A.15.020: 12 weeks each of family and medical leave, 16 or 18 in all",
      kind: "statute",
      checked,
    },
    {
      url: `${law}/RCW/default.aspx?cite=50A.05.010`,
      what: "RCW 50A.05.010: what family leave is, the seven days after a death among it",
      kind: "statute",
      checked,
    },
    {
      url: `${law}/RCW/default.aspx?cite=50A.35.010`,
      what: "RCW 50A.35.010: the job is kept after 180 days, from employers of 15 or more in 2027 and 8 or more from 2028",
      kind: "statute",
      checked,
    },
    {
      url: `${law}/WAC/default.aspx?cite=162-30-020`,
      what: "WAC 162-30-020: leave for as long as they’re disabled by pregnancy, besides family leave",
      kind: "statute",
      checked,
    },
    {
      url: "https://absencesoft.com/resources/which-states-offer-bereavement-leave-to-employees/",
      what: "AbsenceSoft on bereavement leave by state: Washington’s seven days, usable within 12 months",
      kind: "secondary",
      checked,
    },
    {
      url: "https://nationalpartnership.org/wp-content/uploads/2023/02/paid-sick-days-statutes.pdf",
      what: "National Partnership for Women & Families, July 2026: Seattle’s and Tacoma’s own laws",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    "Some cities, such as Seattle, have sick leave laws of their own, which may give more. An Account Policy for Washington is the place for them.",
    "The law as read has bereavement leave in the seven calendar days after a death. A summary says it may be taken within 12 months of one, for any family member. Here it’s within a year, so nobody has less.",
    givenAtOnce,
    replacesMedicalLeave,
    "The weeks are one amount a year for illness, a child and family care together. Here Maternity and Paternity leave have their own.",
    "Someone disabled by pregnancy has leave for as long as they are, besides these weeks, and the law gives no figure for it.",
    "The insurance keeps the job only after 180 days, from employers of 15 or more. Here everyone has the leave from the first day.",
    cutForLeavers(),
    otherLeaveNotChecked,
  ],
  forEachWorker: [
    "Works over 2,080 hours in a year: add an hour to their Sickness for every 40 more with an Adjustment.",
    "Is still disabled by pregnancy or childbirth, or has bonding leave left, when their 18 weeks are used: agree to as long as they need, and add it with an Adjustment.",
    seriouslyIll(12, "state or federal medical leave"),
    leaving(52),
    secondYear,
  ],
};
