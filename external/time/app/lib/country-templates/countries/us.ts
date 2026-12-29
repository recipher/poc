import type { CountryTemplate } from "../template.ts";

/** The day each source here was opened. */
const checked = "2026-12-28";

/** The United States’ federal minimum: the FMLA alone. */
export const unitedStates: CountryTemplate = {
  country: "US",
  version: 1,
  lawAsOf: "2027-01-01",
  grade: "workaround",
  setup: {
    leaveYear: { day: 1, month: 1 },
    holidays: { kind: "fixed" },
    timesheet: null,
    entries: {
      annual: "none",
      sickness: {
        approval: false,
        backdating: "unlimited",
        counting: {
          per: "rolling",
          unit: "days",
          allowance: 60,
          length: { count: 12, unit: "months" },
          runs: "backward",
          proRate: true,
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
          window: { opensWeeksBefore: 12, closes: { count: 1, unit: "years" } },
          mostBlocks: null,
        },
      },
      paternity: {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "arrival",
          unit: "weeks",
          allowance: 12,
          allowanceForSeveral: null,
          window: { opensWeeksBefore: 12, closes: { count: 1, unit: "years" } },
          mostBlocks: null,
        },
      },
      bereavement: "none",
      marriage: "none",
    },
  },
  about: {
    sickness:
      "FMLA leave for the Worker’s own serious health condition: 12 of their own weeks in any 12 months, unpaid. The same 12 weeks cover a birth and caring for family.",
    maternity:
      "FMLA leave, unpaid, for the pregnancy, the birth and the baby’s first 12 months. It’s the same 12 weeks as Sickness.",
    paternity:
      "FMLA leave, unpaid, for the baby’s first 12 months, or before the birth to care for the mother. It’s the same 12 weeks as Sickness.",
  },
  sources: [
    {
      url: "https://www.dol.gov/general/topic/workhours/vacation_leave",
      what: "Department of Labor: no federal law gives vacation or sick leave",
      kind: "official",
      checked,
    },
    {
      url: "https://www.law.cornell.edu/uscode/text/29/2612",
      what: "FMLA, 29 USC 2612: 12 weeks in 12 months",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.law.cornell.edu/uscode/text/29/2611",
      what: "FMLA, 29 USC 2611: who is eligible",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.law.cornell.edu/cfr/text/29/825.200",
      what: "29 CFR 825.200: the 12-month periods, and holidays",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.law.cornell.edu/cfr/text/29/825.120",
      what: "29 CFR 825.120: pregnancy, birth and bonding",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.dol.gov/agencies/whd/fact-sheets/28-fmla",
      what: "Department of Labor: whom the FMLA covers",
      kind: "official",
      checked,
    },
    {
      url: "https://www.everycrsreport.com/files/2026-09-30_R44835_85f857755e0fd6b4ac130f566dd115e6f41540db.pdf",
      what: "Congressional Research Service: no federal paid leave law in September 2026",
      kind: "official",
      checked,
    },
  ],
  cannotHold: [
    "The law gives one 12 weeks for illness, a birth and family care together. Here each Type has its own.",
    "Many states, and some cities, give more, such as paid sick leave. None of that is here: a state’s law needs a Region Policy.",
    "The FMLA is only for a Worker with 12 months’ service and 1,250 hours in the last 12, at a site with 50 employees within 75 miles. Here everyone has it.",
    "The employer may choose another 12-month period. Here it runs back from each day of leave: if yours differs, change it, as this one can give less.",
    "A holiday counts in a whole week of leave. Here it never does.",
    "Leave to care for family has no Type here. For an injured service member it’s 26 weeks.",
  ],
  forEachWorker: [
    "Uses FMLA leave under one Type: take the same time off the others with a negative Adjustment. Without it they only have more.",
    "Needs FMLA leave to care for a partner, child or parent: record it under a Type of its own, up to 12 weeks, or 26 for an injured service member.",
  ],
};
