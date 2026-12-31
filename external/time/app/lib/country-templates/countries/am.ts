import { cutForPartTimers } from "../part-timers.ts";
import type { CountryTemplate } from "../template.ts";

const checked = "2026-12-28";

export const armenia: CountryTemplate = {
  country: "AM",
  version: 2,
  lawAsOf: "2027-01-01",
  grade: "fits",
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
          wholeFirstYear: false,
          accrual: "upfront",
          waitingPeriod: {
            length: 6,
            unit: "months",
            variant: "creditedAtEnd",
          },
          carryOver: {
            tiers: [
              {
                cap: "unlimited",
                expiryMonths: 18,
              },
            ],
            deficitCarries: false,
            protectedBy: [],
          },
          schedulingRules: [
            {
              kind: "requirement",
              id: "one-part",
              length: {
                amount: 2,
                unit: "weeks",
              },
            },
          ],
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
          allowance: 140,
          allowanceForSeveral: 180,
          window: {
            opensWeeksBefore: 10,
            closes: {
              count: 26,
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
          allowance: 5,
          allowanceForSeveral: null,
          window: {
            opensWeeksBefore: 0,
            closes: {
              count: 5,
              unit: "weeks",
            },
          },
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
            allowance: 3,
            deadline: null,
            mostBlocks: 1,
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
            allowance: 3,
            deadline: null,
            mostBlocks: 1,
          },
        },
      },
    },
  },
  about: {
    annual:
      "4 weeks: 20 days on a five-day week and 24 on a six-day week. Leave not taken may be used for 18 months after the year.",
    sickness:
      "Recorded and not counted: the law sets no limit on the leave, only on when an employer may dismiss.",
    maternity:
      "70 days before the birth and 70 after, 110 after for twins. It’s given whole, whenever the baby comes.",
    paternity: "Within 30 days of the birth.",
    bereavement: "Unpaid, for a member of the family.",
    marriage: "Unpaid.",
  },
  sources: [
    {
      url: "https://arlis.am/en/acts/224991",
      what: "Labour Code, the official English translation, with changes to 22 January 2025: arts. 113, 158 to 167, 172, 176 and 176.1",
      kind: "statute",
      checked: "2026-12-31",
    },
    {
      url: "https://gratanet.com/news/armenia-modernizes-labor-law-key-amendments-to-the-labor-code-effective-january-2026",
      what: "The changes of January 2026, none of them to these amounts",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    "Changes after January 2025 were checked in summaries only, which name none to these amounts.",
    "The husband of someone on maternity leave, or caring for a child under 1, may take up to 2 months unpaid. Give it a Type of its own.",
    "Up to 30 working days a year unpaid to care for an ill relative, and 4 for national or religious days, aren’t in this Policy.",
  ],
  forEachWorker: [
    "Has a complicated birth: add 15 days to their Maternity leave with an Adjustment, for 155 in all.",
    `Has a job on the government’s list for extended leave: add 5 days of Annual leave with a Yearly addition, or 15 for the exceptional jobs. On a six-day week Time makes them 6, or 18. ${cutForPartTimers}`,
    `Works in harmful conditions, irregular hours or other work with additional leave: look up the days for their job on a five-day week and add them with a Yearly addition. ${cutForPartTimers}`,
  ],
};
