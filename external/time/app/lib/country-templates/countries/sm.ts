import { cutForPartTimers } from "../part-timers.ts";
import type { CountryTemplate } from "../template.ts";

const checked = "2026-12-28";

/** San Marino's minimum, by one sector's collective agreement. */
export const sanMarino: CountryTemplate = {
  country: "SM",
  version: 2,
  lawAsOf: "2027-01-01",
  grade: "workaround",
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
          allowance: 26,
          proRate: true,
          scalesUp: true,
          accrual: "monthly",
          waitingPeriod: "none",
          carryOver: {
            tiers: [{ cap: "unlimited", expiryMonths: 12 }],
            deficitCarries: false,
            protectedBy: [],
          },
          schedulingRules: [
            {
              kind: "requirement",
              id: "main-holiday",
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
          unit: "calendarDays",
          allowance: 150,
          allowanceForSeveral: null,
          window: {
            opensWeeksBefore: 13,
            closes: { count: 6, unit: "months" },
          },
          mostBlocks: null,
        },
      },
      paternity: {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "arrival",
          unit: "days",
          allowance: 20,
          allowanceForSeveral: null,
          window: { opensWeeksBefore: 0, closes: { count: 5, unit: "months" } },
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
                name: "Death of a relative in the first degree, their own or a partner’s",
                allowance: 3,
                deadline: null,
                mostBlocks: null,
              },
              {
                name: "Death of a relative in the second degree",
                allowance: 2,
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
          gives: { allowance: 13, deadline: null, mostBlocks: 1 },
        },
      },
    },
  },
  about: {
    annual:
      "From the craft sector’s agreement. The only act found sets leave by grade and service.",
    sickness: "Recorded and not counted: the law limits the pay, not the days.",
    maternity: "150 days, from 90 to 30 before the birth.",
    paternity:
      "The law gives 10 days within 5 months. 20 here covers a 2026 bill that doubles them.",
    bereavement: "From the craft sector’s agreement.",
    marriage: "From the craft sector’s agreement.",
  },
  sources: [
    {
      url: "https://www.consigliograndeegenerale.sm/on-line/home/archivio-leggi-decreti-e-regolamenti/documento17017907.html",
      what: "The 1949 act that sets leave by grade and service",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.osla.sm/sites/default/files/field_files/Artigianato%20Contratto%20Unico%202024-2028.pdf",
      what: "Craft sector agreement for 2024 to 2028: annual leave (art. 41), marriage (art. 45) and bereavement",
      kind: "secondary",
      checked,
    },
    {
      url: "https://www.consigliograndeegenerale.sm/on-line/home/documento17134603.html",
      what: "Law 129/2022, arts 12 and 13: 150 days and 10 days",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.consigliograndeegenerale.sm/on-line/home/archivio-leggi-decreti-e-regolamenti/documento17159617.html",
      what: "The 2026 bill in committee: 20 days’ paternity leave",
      kind: "official",
      checked,
    },
  ],
  cannotHold: [
    "Annual, bereavement and marriage leave are one sector’s agreement, not the law. Confirm them with local counsel for yours.",
    "The 1949 act gives office staff 30 days after 15 years. Whether it’s still in force wasn’t found.",
    "Whether the 2026 paternity bill passed wasn’t found, so everyone has its 20 days.",
    "No rule was found for what carries over. Here everything does, for a year.",
    "Parental leave isn’t in this Policy. Give it a Type of its own.",
  ],
  forEachWorker: [
    `Is office staff with 15 years’ service: add 4 days of Annual leave with a Yearly addition, unless counsel says the 1949 act no longer applies. ${cutForPartTimers}`,
    `Is covered by another sector’s agreement: check each figure against it, and add what’s missing with a Yearly addition, or with an Adjustment for an Arrival or an Occasion. ${cutForPartTimers}`,
  ],
};
