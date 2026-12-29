import type { CountryTemplate } from "../template.ts";

/** The day each source here was opened. */
const checked = "2026-12-28";

/** Bhutan’s statutory minimum, as far as it could be read. */
export const bhutan: CountryTemplate = {
  country: "BT",
  version: 1,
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
          allowance: 18,
          proRate: false,
          accrual: "monthly",
          waitingPeriod: "none",
          carryOver: {
            tiers: [{ cap: null, expiryMonths: null }],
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
          allowance: 62,
          allowanceForSeveral: null,
          window: { opensWeeksBefore: 9, closes: { count: 9, unit: "weeks" } },
          mostBlocks: null,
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
          window: { opensWeeksBefore: 4, closes: { count: 26, unit: "weeks" } },
          mostBlocks: null,
        },
      },
      bereavement: "none",
      marriage: "none",
    },
  },
  about: {
    annual:
      "A day and a half a month. The law starts it after probation, of up to 180 days: here it starts at once. Nothing read cuts this for part-timers, so nobody’s is pro-rated.",
    sickness:
      "Recorded and not counted: the sources disagree on how many days a year the law gives.",
    maternity: "At least 2 months, as the most days two months can be.",
    paternity:
      "No dates for it were found in the law, so its Window here is a wide one.",
  },
  sources: [
    {
      url: "https://www.teamed.global/country-hiring-guides/bhutan/hiring-guide",
      what: "A guide to the Act and the Regulation on Working Conditions 2022: every amount here",
      kind: "secondary",
      checked,
    },
    {
      url: "https://www.wipo.int/wipolex/en/text/490670",
      what: "Labour and Employment Act 2007: ss.106 to 108 leave the amounts to rules",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.worldbank.org/content/dam/sites/wbl/documents/pilot/2024-nov-14/WBL24_2-0_Bhutan.pdf",
      what: "World Bank: maternity leave under 14 weeks, and paid leave for fathers",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    "The Regulation on Working Conditions 2022, which sets every amount, couldn’t be opened. They rest on one secondary guide: check them with somebody local first.",
    "Unused annual leave is paid out each year, so none carries over.",
    "The law asks for 12 months’ service before maternity and paternity leave. Here nobody waits.",
    "Casual leave, 5 working days a year, isn’t here: give it a Type of its own.",
  ],
  forEachWorker: [
    "Agrees to keep unused annual leave rather than be paid for it: add those days to the next Leave year with an Adjustment.",
  ],
};
