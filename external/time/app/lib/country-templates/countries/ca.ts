import type { CountryTemplate } from "../template.ts";

/** The day each source here was opened. */
const checked = "2026-12-28";

/** Canada’s statutory minimum for federally regulated employers. */
export const canada: CountryTemplate = {
  country: "CA",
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
          allowance: 10,
          steps: {
            countFrom: "reachedIn",
            list: [
              { months: 60, allowance: 15 },
              { months: 120, allowance: 20 },
            ],
          },
          proRate: true,
          scalesUp: true,
          wholeFirstYear: false,
          accrual: "upfront",
          waitingPeriod: {
            length: 12,
            unit: "months",
            variant: "nothingUntilEnd",
          },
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
          allowance: 10,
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
          unit: "weeks",
          allowance: 17,
          allowanceForSeveral: null,
          window: {
            opensWeeksBefore: 13,
            closes: { count: 17, unit: "weeks" },
          },
          mostBlocks: null,
        },
      },
      paternity: {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "arrival",
          unit: "weeks",
          allowance: 63,
          allowanceForSeveral: null,
          window: { opensWeeksBefore: 0, closes: { count: 78, unit: "weeks" } },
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
                name: "Death of a close relative",
                allowance: 10,
                deadline: null,
                mostBlocks: 2,
              },
              {
                name: "Death of a child under 18",
                allowance: 40,
                deadline: null,
                mostBlocks: 2,
              },
              {
                name: "Stillbirth",
                allowance: 40,
                deadline: null,
                mostBlocks: 2,
              },
              {
                name: "Another loss of a pregnancy",
                allowance: 3,
                deadline: null,
                mostBlocks: 2,
              },
            ],
          },
        },
      },
      marriage: "none",
    },
  },
  about: {
    annual:
      "Only for employers under the Canada Labour Code, such as banks, airlines and telecoms. 2 weeks after a year, 3 after five and 4 after ten.",
    sickness:
      "Medical leave with pay. The law gives 3 days after 30 days’ employment, then one a month to 10. Here all 10 come at once.",
    maternity:
      "From 13 weeks before the due date to 17 after the birth. Parental leave comes after it.",
    paternity:
      "Parental leave: up to 63 weeks for one parent, within 78 weeks of the birth.",
    bereavement:
      "10 days, or 8 weeks for a child. The leave ends 6 weeks after the funeral, 12 for a child, and 26 after the loss of a pregnancy.",
  },
  sources: [
    {
      url: "https://www.canada.ca/en/services/jobs/workplace/federal-labour-standards/vacations-holidays.html",
      what: "Vacation: 2, 3 and 4 weeks, begun within 10 months",
      kind: "official",
      checked,
    },
    {
      url: "https://www.canada.ca/en/services/jobs/workplace/federal-labour-standards/leaves.html",
      what: "Medical, maternity, parental, bereavement and pregnancy loss leave",
      kind: "official",
      checked,
    },
    {
      url: "https://www.canada.ca/en/employment-social-development/programs/laws-regulations/labour/interpretations-policies/medical-leave-pay.html",
      what: "Medical leave with pay: how it’s earned and carried over",
      kind: "official",
      checked,
    },
    {
      url: "https://www.canada.ca/en/services/jobs/workplace/federally-regulated-industries.html",
      what: "Whom the Code covers",
      kind: "official",
      checked,
    },
    {
      url: "https://gazette.gc.ca/rp-pr/p2/2026/2026-12-02/html/si-tr75-eng.html",
      what: "SI/2026-75: leave for the placement of a child from 13 December 2026",
      kind: "official",
      checked,
    },
  ],
  cannotHold: [
    "Most employers in Canada are under their province’s law, not this. Don’t give this Policy to their Workers as it stands: each province needs a Region Policy.",
    "The Code’s own text wasn’t read, only the government’s pages. They don’t say whether a holiday in a vacation adds a day, or whether twins change anything. Time never charges a Holiday.",
    "Two parents who share parental leave have 71 weeks between them. Here each has 63.",
    "Vacation must begin within 10 months of the year it’s earned in, unless it’s put off or given up in writing. Time never lets it lapse.",
    "Up to 27 unpaid weeks of medical leave, 16 for the placement of a child and the Code’s other leave aren’t in this Policy.",
    "A year’s Annual leave is earned in the year before it. Time still cuts it to a share for someone who leaves part-way through the year they take it in.",
    "The law gives the year’s Sickness whole. Time cuts it to a share for someone who leaves part-way through a Leave year.",
  ],
  forEachWorker: [
    "Takes parental leave after her maternity leave: record it under a Type of its own, up to 63 weeks within 78 weeks of the birth.",
    "Works more than five days a week: for a child’s death or a stillbirth, add 8 days of Bereavement leave with an Adjustment for each day over five.",
    "Leaves part-way through a Leave year, after their first 12 months: give them the whole of that year’s Annual leave, not a share, with an Adjustment.",
    "Leaves part-way through a Leave year: give them the whole of that year’s Sickness, not a share, with an Adjustment.",
  ],
};
