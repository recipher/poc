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

const statutes = "https://legislature.vermont.gov/statutes/section/21/005";

/** What Vermont's law adds to the USA's. */
export const vermont: CountryTemplate = {
  country: "US",
  region: "US-VT",
  version: 1,
  lawAsOf: "2027-01-01",
  grade: "workaround",
  setup: {
    leaveYear: null,
    holidays: null,
    timesheet: null,
    entries: {
      annual: "none",
      // A joiner earns the hours for a year before using any.
      sickness: hoursEachYear(40, {
        wait: { length: 12, unit: "months", variant: "creditedAtEnd" },
      }),
      maternity: weeksEachArrival(12, 40),
      paternity: weeksEachArrival(12, 12),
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
                name: "Death of a family member",
                allowance: 2,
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
      "Earned sick time, for their own health or their family’s: an hour for every 52 worked, up to 40 a year. The employer may have a joiner wait a year. If yours has them wait less, change the Waiting period.",
    maternity:
      "Unpaid: 12 weeks in 12 months for the pregnancy, the birth and the child. Federal law gives as much, but only from employers of 50 or more: Vermont’s is of 10 or more.",
    paternity:
      "Unpaid: 12 weeks in 12 months for a new child, from employers of 10 or more.",
    bereavement:
      "Unpaid. Up to two weeks for a death in the family, within a year of it, no more than five workdays in a row.",
  },
  sources: [
    {
      url: `${statutes}/00482`,
      what: "21 VSA 482: 40 hours of sick time a year, and waiting up to a year",
      kind: "statute",
      checked,
    },
    {
      url: `${statutes}/00483`,
      what: "21 VSA 483: what it’s for, and how it’s used",
      kind: "statute",
      checked,
    },
    {
      url: `${statutes}/00471`,
      what: "21 VSA 471: whom parental and family leave is from and for, and what bereavement leave is",
      kind: "statute",
      checked,
    },
    {
      url: `${statutes}/00472`,
      what: "21 VSA 472: 12 weeks in 12 months, two of them at most for bereavement",
      kind: "statute",
      checked,
    },
  ],
  cannotHold: [
    givenAtOnce,
    replacesMedicalLeave,
    "The 12 weeks are one amount in 12 months for illness, a child, family care and bereavement together. Here each Type has its own.",
    "At most two weeks of bereavement leave in 12 months, however many die, and at most five workdays in a row. Time limits neither.",
    "Parental and bereavement leave are from employers of 10 or more, and family leave of 15 or more, after a year at 30 hours a week. Here everyone has them from the first day.",
    "The state’s paid family leave insurance is voluntary for private employers, so it isn’t here.",
    cutForLeavers(),
    otherLeaveNotChecked,
  ],
  forEachWorker: [
    seriouslyIll(12, "state or federal medical leave"),
    leaving(40),
    secondYear,
  ],
};
