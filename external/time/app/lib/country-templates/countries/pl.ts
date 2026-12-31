import { cutForPartTimers } from "../part-timers.ts";
import type { CountryTemplate } from "../template.ts";

const checked = "2026-12-28";

export const poland: CountryTemplate = {
  country: "PL",
  version: 3,
  lawAsOf: "2027-01-01",
  grade: "fits",
  setup: {
    leaveYear: { day: 1, month: 1 },
    holidays: { kind: "fixed" },
    timesheet: null,
    entries: {
      annual: {
        approval: true,
        backdating: "none",
        counting: {
          per: "leaveYear",
          unit: "days",
          allowance: 20,
          steps: {
            countFrom: "reachedIn",
            list: [{ months: 120, allowance: 26 }],
          },
          proRate: true,
          scalesUp: true,
          wholeFirstYear: false,
          accrual: "upfront",
          waitingPeriod: "none",
          carryOver: {
            tiers: [{ cap: "unlimited", expiryMonths: 45 }],
            deficitCarries: false,
            protectedBy: [],
          },
          schedulingRules: [
            {
              kind: "requirement",
              id: "two-weeks",
              length: { amount: 2, unit: "weeks" },
            },
          ],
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
          allowance: 20,
          allowanceForSeveral: 31,
          window: { opensWeeksBefore: 6, closes: { count: 37, unit: "weeks" } },
          mostBlocks: null,
        },
      },
      paternity: {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "arrival",
          unit: "calendarDays",
          allowance: 16,
          allowanceForSeveral: null,
          window: { opensWeeksBefore: 0, closes: { count: 1, unit: "years" } },
          mostBlocks: 3,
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
                name: "Death of a spouse, child, parent or step-parent",
                allowance: 2,
                deadline: null,
                mostBlocks: null,
              },
              {
                name: "Death of a brother, sister, parent-in-law, grandparent or dependant",
                allowance: 1,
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
          gives: {
            cases: [
              {
                name: "The Worker’s own wedding",
                allowance: 2,
                deadline: null,
                mostBlocks: null,
              },
              {
                name: "A child’s wedding",
                allowance: 1,
                deadline: null,
                mostBlocks: null,
              },
            ],
          },
        },
      },
    },
  },
  about: {
    annual:
      "20 days, and 26 from 10 years’ service, which counts earlier jobs and education. Unused days are due by 30 September, and the claim to them lapses 3 years later: 45 months after their year.",
    sickness:
      "Recorded and not counted. No limit on the days off was confirmed.",
    maternity:
      "Up to 6 of the weeks before the due date. 31 weeks for two children.",
    paternity:
      "2 weeks of paternity leave, in up to 2 parts, before the child is one, and the 2 days off for a birth: 16 calendar days in all.",
    bereavement:
      "The first Case is for a stepfather or stepmother too, and the second for anyone the Worker supports or cares for.",
  },
  sources: [
    {
      url: "https://api.sejm.gov.pl/eli/acts/DU/2025/277/text.pdf",
      what: "Labour Code, consolidated 2025: arts 154 to 168, 180, 182³ and 291",
      kind: "statute",
      checked: "2026-12-31",
    },
    {
      url: "https://api.sejm.gov.pl/eli/acts/DU/2014/1632/text.pdf",
      what: "Regulation on excusing absence: s 15, days for a wedding, birth or death",
      kind: "statute",
      checked,
    },
    {
      url: "https://api.sejm.gov.pl/eli/acts/DU/2025/913/text.pdf",
      what: "Act on the employment of people with disabilities: art 19, 10 more days",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.infor.pl/prawo/praca/urlopy-pracownicze/6955632,od-czego-zalezy-dlugosc-urlopu-wypoczynkowego-20-czy-26-dni-zmiany-2026.html",
      what: "Contracts of mandate and self-employment that count as service from 2026",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    "The 10 years count every earlier job, and school or university. Time counts from the Service date, so it needs setting back.",
    "4 days a year may be taken on the day they’re asked for. Here all Annual leave needs approval first.",
    "Parental leave after maternity leave isn’t in this Policy. Give it a Type of its own.",
  ],
  forEachWorker: [
    "Worked for other employers before: set their Service date earlier by all those years. From 2026 years on a contract of mandate or self-employed count too, if they’re proved.",
    "Has finished school or university: set their Service date earlier again, by 3 years at most for basic vocational school, 5 for secondary vocational school, 4 for general secondary school, 6 for post-secondary school or 8 for university. Only one counts, and not the years they worked while there.",
    `Has a moderate or severe disability: from a year after it was certified, add 10 days of Annual leave with a Yearly addition. Its first Leave year is the one that date falls in, or this one if it has passed. Someone with more than 26 days has none of these. ${cutForPartTimers}`,
    "Is part-time, or joins or leaves part-way through the year: the law rounds their days up to a whole one. Make up the half day with an Adjustment.",
    "Has three, four, or five or more children born together: add 2, 4 or 6 weeks to their Maternity leave with an Adjustment.",
  ],
};
