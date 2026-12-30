import { cutByDaysWorked } from "../part-timers.ts";
import type { CountryTemplate } from "../template.ts";

const checked = "2026-12-30";

export const jamaica: CountryTemplate = {
  country: "JM",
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
            list: [{ months: 108, allowance: 15 }],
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
          allowance: 10,
          proRate: true,
          scalesUp: true,
          wholeFirstYear: true,
          wholeLastYearFrom: "first",
          accrual: "upfront",
          waitingPeriod: {
            length: 4,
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
            closes: { count: 26, unit: "weeks" },
          },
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
      "Two of the Worker’s normal weeks for a year with more than 220 days worked, and three from 10 years’ service (Schedule). It’s given in the year after (para. 4). The Step comes in the tenth Leave year, for leave taken in the eleventh. Holidays and paid leave count as days worked.",
    sickness:
      "Two of the Worker’s normal weeks in each year after the first. In the first it’s a day for every 22 worked, once they’ve worked 110, which can come to 12 days on a five-day week (para. 8). Here the whole two weeks come after 4 months, in the first year too.",
    maternity:
      "Up to 12 weeks for each pregnancy, in one or more periods (s.3). The Act sets no dates, so the Window is a wide one. It asks for 52 weeks’ employment first. Here nobody has to wait.",
  },
  sources: [
    {
      url: "https://www.mlss.gov.jm/wp-content/uploads/2018/02/Employment-Flexible-Work-Arrangements-Miscellaneous-Provisions-Act-2014.pdf",
      what: "Employment (Flexible Work Arrangements) (Miscellaneous Provisions) Act 2014, on the ministry’s site: it changes para. 4 of the Order, not the amounts",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.mlss.gov.jm/wp-content/uploads/2018/02/Holidays-with-Pay-Order-of-1973.pdf",
      what: "Holidays with Pay Order, 1973, on the labour ministry’s site, with pages revised to 1994: paras 2 to 10 and the Schedule",
      kind: "statute",
      checked,
    },
    {
      url: "https://laws.moj.gov.jm/library/statute/the-holidays-with-pay-act/download",
      what: "Holidays with Pay Act, in the Ministry of Justice’s edition, with pages revised to 2011: ss. 2 to 4",
      kind: "statute",
      checked,
    },
    {
      url: "https://laws.moj.gov.jm/library/statute/the-maternity-leave-act/download",
      what: "Maternity Leave Act, 1979, in the Ministry of Justice’s edition: ss. 2 to 5",
      kind: "statute",
      checked,
    },
    {
      url: "https://laws.moj.gov.jm/library/statute/the-maternity-leave-act",
      what: "Ministry of Justice: no amendment to the Maternity Leave Act listed",
      kind: "official",
      checked,
    },
    {
      url: "https://jamaica-gleaner.com/article/commentary/20261206/orville-taylor-leave-it-or-lose-it",
      what: "The Gleaner, December 2026: the Order of 1973 still governs private Workers’ leave",
      kind: "secondary",
      checked,
    },
    {
      url: "https://jamaica-gleaner.com/article/news/20260621/more-time-hands-dads-paternity-leave-reshaping-fatherhood-jamaica",
      what: "The Gleaner, June 2026: no law gives Paternity leave in the private sector",
      kind: "secondary",
      checked,
    },
    {
      url: "https://vacationtracker.io/leave-laws/north-america/jamaica/",
      what: "Vacation Tracker, December 2026: no law on bereavement leave",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    "Annual leave depends on the days worked in the year: none under 110, then a day for every 22, then the whole 2 or 3 weeks over 220. Here it’s earned month by month, whatever the days worked.",
    "Annual leave is to be given in the year after it’s earned, and saved up for 3 years only where an agreement says so (para. 4). Here it never lapses.",
    "Annual leave is taken in one or two unbroken periods (para. 4). Time doesn’t say so.",
    "A paid sick day isn’t owed for a day covered by National Insurance benefit (para. 8). Time doesn’t check that.",
    "The Order can be read as giving the third week only for years after the tenth. Here the tenth has it too.",
    "Casual workers have a payment of 3% of their wages in place of Annual leave (para. 6). The Order doesn’t cover government staff, or a director a company employs.",
    "No law was found on leave for a father, a death or a marriage in the private sector, so there’s none here.",
  ],
  forEachWorker: [
    "Leaves partway through a Leave year: after 110 days worked in it they’re owed a day for every 22, any part counting as a whole day, and after more than 220 the whole 2 or 3 weeks (para. 7). Add what Time’s share falls short of with an Adjustment.",
    "Has used all their Sickness in their first Leave year, and is ill again: the law may owe them up to 2 more days, or 3 on a six-day week. Count a day for every 22 worked, any part as a whole day, and add the rest with an Adjustment (para. 8).",
    `Works 3 or 4 days a week: the law gives them a day for every 22 worked, more than two of their own weeks. Add 4 days of Annual leave with a Yearly addition. ${cutByDaysWorked}`,
    "Is still ill from the pregnancy or birth after 12 weeks, or has a baby whose health needs her: add up to 14 weeks to her Maternity leave with an Adjustment that also makes its Window close later. More may follow on medical advice (s.3).",
    "Came with a business that changed hands: set their Service date to when they joined it, as their employment isn’t broken (para. 10).",
  ],
};
