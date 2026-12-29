import type { CountryTemplate } from "../template.ts";

/** The day each source here was opened. */
const checked = "2026-12-28";

/** Malaysia’s statutory minimum, by the Employment Act 1955. */
export const malaysia: CountryTemplate = {
  country: "MY",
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
          allowance: 8,
          steps: {
            countFrom: "reachedIn",
            list: [
              { months: 24, allowance: 12 },
              { months: 60, allowance: 16 },
            ],
          },
          proRate: false,
          accrual: "monthly",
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
        counting: {
          per: "leaveYear",
          unit: "days",
          allowance: 74,
          steps: {
            countFrom: "reachedIn",
            list: [
              { months: 24, allowance: 78 },
              { months: 60, allowance: 82 },
            ],
          },
          proRate: false,
          wholeFirstYear: true,
          accrual: "upfront",
          waitingPeriod: "none",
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
          unit: "calendarDays",
          allowance: 98,
          allowanceForSeveral: null,
          window: { opensWeeksBefore: 5, closes: { count: 14, unit: "weeks" } },
          mostBlocks: null,
        },
      },
      paternity: {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "arrival",
          unit: "calendarDays",
          allowance: 7,
          allowanceForSeveral: null,
          window: { opensWeeksBefore: 1, closes: { count: 8, unit: "weeks" } },
          mostBlocks: 1,
        },
      },
      bereavement: "none",
      marriage: "none",
    },
  },
  about: {
    annual:
      "8 days a year, 12 from 2 years’ service and 16 from 5, to take by 12 months after the year they’re for. Nothing read cuts this for part-timers, so nobody’s is pro-rated.",
    sickness:
      "14 days a calendar year, 18 from 2 years’ service and 22 from 5, and 60 more in hospital. Both are one Type here.",
    maternity:
      "98 days in a row, from 30 days before the expected date at the earliest.",
    paternity:
      "7 days in a row, with weekends. No dates for it were found in the law, so its Window here is a wide one.",
  },
  sources: [
    {
      url: "https://faolex.fao.org/docs/pdf/mal249118.pdf",
      what: "Employment Act 1955, reprint of 2023: s.60F, sick leave",
      kind: "statute",
      checked,
    },
    {
      url: "https://repository.mediu.edu.my/files/29/Malaysia%20Employment%20Act%201955.pdf",
      what: "Employment Act 1955 before the change of 2022: s.60E, annual leave",
      kind: "statute",
      checked,
    },
    {
      url: "https://global.lockton.com/us/en/news-insights/malaysia-to-expand-family-leave-entitlements",
      what: "The change of 2022, in force from 1 January 2023: maternity and paternity leave",
      kind: "secondary",
      checked,
    },
    {
      url: "https://sagc.sabah.gov.my/sites/default/files/law/Labour%20Ordinance%20%28Sabah%20Cap.%2067%29.pdf",
      what: "Sabah’s Labour Ordinance: ss.104D and 104EA, the same annual and paternity leave",
      kind: "statute",
      checked,
    },
  ],
  cannotHold: [
    "The 60 days in hospital are apart from ordinary sick leave. Time adds them together and doesn’t tell them apart.",
    "Paternity leave is for married men with 12 months’ service, for 5 births. Here everyone has it.",
    "The Act leaves out only the rest day and Holidays, so whether a Saturday nobody works may use a day isn’t settled. Here it never does.",
    "The change of 2022, which gives maternity and paternity leave as they’re set here, was read only in an insurance broker’s article, not in the Act. Annual leave was read in the Act as it was before that change.",
    "Sarawak’s own Ordinance wasn’t read.",
    "The law gives the year’s Sickness whole. Time cuts it to a share for someone who leaves part-way through a Leave year.",
  ],
  forEachWorker: [
    "Was off sick this calendar year in a Leave year that runs past 31 December: on 1 January add those days back to their Sickness with an Adjustment, as the law’s year starts again then.",
    "Leaves part-way through a Leave year: give them the whole of that year’s Sickness, not a share, with an Adjustment.",
  ],
};
