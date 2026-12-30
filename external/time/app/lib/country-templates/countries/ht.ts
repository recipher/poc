import type { CountryTemplate } from "../template.ts";

const checked = "2026-12-30";

/** Haiti’s statutory minimum, by the Code du travail as updated in 1984 and 2003. */
export const haiti: CountryTemplate = {
  country: "HT",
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
          allowance: 15,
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
          allowance: 15,
          proRate: false,
          wholeFirstYear: false,
          wholeLastYearFrom: "second",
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
          allowance: 84,
          allowanceForSeveral: null,
          window: { opensWeeksBefore: 6, closes: { count: 12, unit: "weeks" } },
          mostBlocks: 1,
        },
      },
      paternity: "none",
      bereavement: "none",
      marriage: "none",
    },
  },
  about: {
    annual:
      "15 days in a row after a year’s service, 13 working days and 2 Sundays. Holidays and days off ill don’t use them (art. 123). Someone who leaves partway through a year is due a day and a quarter for each month (art. 124).",
    sickness:
      "15 days a year on full pay, with a certificate from the company’s doctor or the public health service (art. 131). The law doesn’t say if rest days count, so they’re Working days here.",
    maternity:
      "12 weeks, 6 before the birth and 6 after (arts. 321 and 322). The employer pays only 6 of them until the insurer, OFATMA, runs maternity insurance. The Code can be read as giving only those 6 until then, but the ILO’s guide gives 12.",
  },
  sources: [
    {
      url: "https://oig.cepal.org/sites/default/files/2003_codtravail_hti.pdf",
      what: "Code du travail, the decree of 24 February 1984 updated by the law of 5 June 2003, on a UN agency’s site: arts. 36, 82, 117, 123 to 131, 257 and 320 to 328",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.haitilibre.com/docs/loi-24-3-8.pdf",
      what: "The law of 11 September 2017 on working time, from Le Moniteur: it repeals arts. 96 to 108 and 120 to 122, and leaves those on leave as they were",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.betterwork.org/wp-content/uploads/BWH_LLG_2017_French_Final_Book.pdf",
      what: "The ILO and IFC’s guide to Haitian labour law, 2017: annual, sick and maternity leave",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    "In their first year a Worker is due sick leave only in proportion to the time worked so far (art. 131). Here they have all 15 days from the start.",
    "Annual leave isn’t meant to build up. Two years’ may be put together only for a serious cause, and with the Direction du travail’s permission (art. 130). Time never lets it lapse.",
    "A contract may be ended when an illness has lasted 3 months (art. 36). Time doesn’t track that.",
    "The Code gives no leave for a father, a death or a marriage.",
    "Domestic workers are under rules of their own, which name no paid leave (art. 257).",
    "No change to these articles was found after 2003, but Le Moniteur can’t be searched in full. A reform of the Code was being discussed in 2026.",
  ],
  forEachWorker: [
    "Has her baby after the expected date: the 6 weeks after the birth stay whole (art. 323). Add the days it was late to her Maternity leave with an Adjustment.",
    "Loses a pregnancy, or has a premature baby who isn’t viable: the leave is 2 to 4 weeks, as the certificate says (art. 327). Set it with an Adjustment to her Maternity leave.",
    "Can’t do her job safely because of the pregnancy or a recent birth, and there’s no other work for her: she’s due up to 90 days’ unpaid leave more (art. 328). Record it under a Type of its own.",
    "Is an apprentice: they’re due at least 15 days’ leave every 6 months (art. 82). Add 15 days of Annual leave with a Yearly addition. Its last Leave year is the one in which the apprenticeship ends. Let them take the first 15 days after 6 months.",
    "Is a seasonal worker who had no rest day in lieu: they’re due a day of Annual leave for each Sunday or Holiday worked (art. 117). Add them with an Adjustment.",
  ],
};
