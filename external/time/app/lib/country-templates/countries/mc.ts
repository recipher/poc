import type { CountryTemplate } from "../template.ts";

/** The day each source here was opened. */
const checked = "2026-12-28";

/** Monaco's statutory minimum. */
export const monaco: CountryTemplate = {
  country: "MC",
  version: 1,
  lawAsOf: "2027-01-01",
  grade: "workaround",
  setup: {
    leaveYear: { day: 1, month: 5 },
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
          allowance: 30,
          steps: {
            countFrom: "reachedIn",
            list: [
              { months: 240, allowance: 32 },
              { months: 300, allowance: 34 },
              { months: 360, allowance: 36 },
            ],
          },
          accrual: "monthly",
          waitingPeriod: "none",
          carryOver: {
            tiers: [{ cap: "unlimited", expiryMonths: 12 }],
            deficitCarries: false,
            protectedBy: [],
          },
          schedulingRules: [
            { kind: "mostInOneBlock", length: { amount: 24, unit: "days" } },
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
          allowance: 18,
          allowanceForSeveral: 34,
          window: { opensWeeksBefore: 26, closes: { count: 1, unit: "years" } },
          mostBlocks: null,
        },
      },
      paternity: {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "arrival",
          unit: "calendarDays",
          allowance: 25,
          allowanceForSeveral: 32,
          window: { opensWeeksBefore: 0, closes: { count: 22, unit: "weeks" } },
          mostBlocks: null,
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
                name: "Death of a partner, a child, a parent, a sibling, a grandparent or a grandchild",
                allowance: 2,
                deadline: null,
                mostBlocks: null,
              },
              {
                name: "Death of a partner’s parent",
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
                name: "Their own marriage",
                allowance: 4,
                deadline: null,
                mostBlocks: null,
              },
              {
                name: "The marriage of a child",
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
      "2.5 days a month from May to April, counted Monday to Saturday, so that a full week of leave uses 6. 2, 4 and 6 days more after 20, 25 and 30 years with the company.",
    sickness: "Recorded and not counted: the law limits the pay, not the days.",
    maternity:
      "8 weeks before the due date and 10 after, for a first or second child. 34 weeks with twins.",
    paternity:
      "21 days in a row, or 28 with two or more babies, starting within 4 months, and 2 days for the birth. 2 more here hold a rest day or a Holiday among those 2.",
  },
  sources: [
    {
      url: "https://monentreprise.gouv.mc/en/themes/employment/employment-regulations/leave-and-leave-sharing/paid-annual-leave",
      what: "Annual leave, days for service and for children, and when it’s taken",
      kind: "official",
      checked,
    },
    {
      url: "https://monentreprise.gouv.mc/en/themes/employment/employment-regulations/leave/compassionate-and-special-leave",
      what: "Leave for marriages, births and deaths",
      kind: "official",
      checked,
    },
    {
      url: "https://monentreprise.gouv.mc/en/themes/employment/employment-regulations/leave-and-leave-sharing/maternity-leave",
      what: "Maternity leave by number of children",
      kind: "official",
      checked,
    },
    {
      url: "https://monservicepublic.gouv.mc/en/themes/employment/employees/leave-and-leave-sharing/paternity-leave",
      what: "Paternity leave",
      kind: "official",
      checked,
    },
    {
      url: "https://cms.law/fr/mco/publication/le-droit-au-repos-et-les-conges-payes-a-monaco",
      what: "Annual leave law",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    "Annual leave is earned from May to April and taken in the next year. Here a Worker can take it as they earn it, sooner than the law asks.",
    "No act’s own text was read, only the state’s pages. They don’t say what carries over beyond the year for taking it.",
    "Up to 24 days belong in one go between 1 May and 31 October. Approvers watch it.",
    "Leave for a partner’s parent’s death needs 3 months’ service. Here nobody waits.",
  ],
  forEachWorker: [
    "Is a mother of children under 16: check the day of Annual leave more for each, 5 at most, and add them with an Adjustment.",
    "Is having their third child or a later one: add 8 weeks to their Maternity leave with an Adjustment.",
    "Has three or more babies at once: add 12 weeks to their Maternity leave with an Adjustment.",
    "Has two or more children already: add 7 days to their Paternity leave with an Adjustment.",
    "Has an illness from the pregnancy or the birth: add up to 2 weeks before and 4 after with an Adjustment.",
    "Has a newborn in hospital for over 6 weeks: add the weeks the law gives with an Adjustment.",
    "Splits their summer leave: check the days the law adds, and add them with an Adjustment.",
    "Has service with another employer: set no Service date for it, as only years with this company count.",
  ],
};
