import type { CountryTemplate } from "../template.ts";

const checked = "2026-12-28";

export const monaco: CountryTemplate = {
  country: "MC",
  version: 3,
  lawAsOf: "2027-01-01",
  grade: "fits",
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
          canBeTaken: "nextYear",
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
      "2.5 days a month from May to April, taken from the next May. Counted Monday to Saturday, so that a full week of leave uses 6. 2, 4 and 6 days more after 20, 25 and 30 years with the company.",
    sickness: "Recorded and not counted: the law limits the pay, not the days.",
    maternity:
      "8 weeks before the due date and 10 after, for a first or second child. 34 weeks with twins.",
    paternity:
      "21 days in a row, or 28 with two or more babies, starting within 4 months, and 2 days for the birth. 2 more here hold a rest day or a Holiday among those 2.",
  },
  sources: [
    {
      url: "https://legimonaco.mc/tnc/loi/1956/07-26-619/",
      what: "Act 619 of 26 July 1956, as amended: arts. 1 to 9, on annual leave",
      kind: "statute",
      checked: "2026-12-30",
    },
    {
      url: "https://monentreprise.gouv.mc/en/themes/employment/employment-regulations/leave-and-leave-sharing/paid-annual-leave",
      what: "Annual leave, days for service and for children, and when it’s taken",
      kind: "official",
      checked: "2026-12-30",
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
      url: "https://www.fedem.mc/mbn/juridique/cahier-juridique-mbn-87/cahier-juridique-mbn-87.pdf",
      what: "The employers’ federation, July 2024: untaken leave is carried over by agreement",
      kind: "secondary",
      checked: "2026-12-30",
    },
    {
      url: "https://cms.law/fr/mco/publication/le-droit-au-repos-et-les-conges-payes-a-monaco",
      what: "Annual leave law",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    "The Act on annual leave doesn’t say how long untaken leave is kept. The 12 months here are this template’s own choice, and an employer and a Worker may agree to longer.",
    "The Act on annual leave was read. The rest is from the state’s pages.",
    "Up to 24 days belong in one go between 1 May and 31 October. Approvers watch it.",
    "Leave for a partner’s parent’s death needs 3 months’ service. Here nobody waits.",
  ],
  forEachWorker: [
    "Was employed before Time was in use: add what they haven’t taken of the Annual leave they earned to last 30 April to this Leave year with an Adjustment.",
    "Is a mother of children under 16: check the day of Annual leave more for each, 5 at most, and add it with a Yearly addition for each child. Its last Leave year is the one before that in which the child turns 16, as their age on the 30 April it ends counts. The law gives the days whole to someone who joined part-way through it, once they’ve earned 6 days: make up what Time cuts with an Adjustment to the next.",
    "Is having their third child or a later one: add 8 weeks to their Maternity leave with an Adjustment.",
    "Has three or more babies at once: add 12 weeks to their Maternity leave with an Adjustment.",
    "Has two or more children already: add 7 days to their Paternity leave with an Adjustment.",
    "Has an illness from the pregnancy or the birth: add up to 2 weeks before and 4 after with an Adjustment.",
    "Has a newborn in hospital for over 6 weeks: add the weeks the law gives with an Adjustment.",
    "Splits their summer leave: check the days the law adds, and add them with an Adjustment.",
    "Has service with another employer: set no Service date for it, as only years with this company count, any before a break included.",
  ],
};
