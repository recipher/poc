import type { CountryTemplate } from "../template.ts";

/** The day each source here was opened. */
const checked = "2026-12-28";

/** South Africa’s statutory minimum, by the Basic Conditions of Employment Act. */
export const southAfrica: CountryTemplate = {
  country: "ZA",
  version: 1,
  lawAsOf: "2027-01-01",
  grade: "workaround",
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
          allowance: 15,
          proRate: true,
          scalesUp: true,
          accrual: "monthly",
          waitingPeriod: "none",
          carryOver: {
            tiers: [{ cap: "unlimited", expiryMonths: null }],
            deficitCarries: true,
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
          allowance: 30,
          proRate: true,
          scalesUp: true,
          wholeFirstYear: false,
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
          allowance: 133,
          allowanceForSeveral: null,
          window: { opensWeeksBefore: 4, closes: { count: 6, unit: "months" } },
          mostBlocks: 1,
        },
      },
      paternity: {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "arrival",
          unit: "calendarDays",
          allowance: 133,
          allowanceForSeveral: null,
          window: { opensWeeksBefore: 0, closes: { count: 6, unit: "months" } },
          mostBlocks: 1,
        },
      },
      bereavement: {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "leaveYear",
          unit: "days",
          allowance: 3,
          proRate: false,
          wholeFirstYear: false,
          accrual: "upfront",
          waitingPeriod: {
            length: 4,
            unit: "months",
            variant: "creditedAtEnd",
          },
          carryOver: {
            tiers: [{ cap: null, expiryMonths: null }],
            deficitCarries: false,
            protectedBy: [],
          },
        },
      },
      marriage: "none",
    },
  },
  about: {
    annual:
      "21 days in a row, which hold 15 Working days on a five-day week and 18 on six.",
    sickness:
      "The law gives 30 days, or 36 on a six-day week, for each 36 months, and all of them may be taken early. Here they come every year, so nobody has fewer than the law still owes.",
    maternity:
      "Parental leave, unpaid: 4 months and 10 days shared by both parents, or 4 months for a single parent or the only one employed. Here each parent has the whole amount, 133 days at most.",
    paternity:
      "The other parent’s share of the same 4 months and 10 days. Both must agree on it, or split it as equally as they can.",
    bereavement:
      "Family responsibility leave: one amount of 3 days a year for a death and for a sick child. It’s for a spouse or partner, parent, grandparent, child, grandchild, brother or sister, after 4 months. Don’t add a second Type for a sick child.",
  },
  sources: [
    {
      url: "https://www.gov.za/sites/default/files/gcis_document/201409/a75-97.pdf",
      what: "Basic Conditions of Employment Act 75 of 1997, as enacted: ss 19 to 27",
      kind: "statute",
      checked,
    },
    {
      url: "https://cms.law/en/zaf/legal-updates/equal-parenting-affirmed-in-the-constitutional-court-s-landmark-judgment-on-parental-leave",
      what: "CMS: the Constitutional Court’s ruling of 3 October 2025 and the rules until the Act is changed",
      kind: "secondary",
      checked,
    },
    {
      url: "https://cge.org.za/wp-content/uploads/2026/05/Summary-Van-Wyk-v-Minister-of-Employment-and-Labour-Constitutional-Court.docx",
      what: "Commission for Gender Equality: its summary of the judgment",
      kind: "official",
      checked,
    },
    {
      url: "https://wageindicator.org/en-za/work-in-south-africa/labour-law/family-responsibilities/",
      what: "WageIndicator, April 2026: family responsibility leave as s 27 stands",
      kind: "secondary",
      checked,
    },
    {
      url: "https://www.legal500.com/intelligence/south-africa/employment-and-hr/understanding-parental-leave-in-south-africa",
      what: "Family responsibility leave for a birth was repealed from 2020",
      kind: "secondary",
      checked,
    },
    {
      url: "https://wageindicator.org/en-za/work-in-south-africa/labour-law/sick-leave/",
      what: "WageIndicator: 30 or 36 days of sick leave in 3 years",
      kind: "secondary",
      checked,
    },
    {
      url: "https://pmg.org.za/call-for-comment/1685",
      what: "The draft Labour Law Amendment Bill of February 2026, which isn’t law",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    "Sick leave runs over 36 months, longer than Time can count. Here someone could have 90 days in that time, not 30.",
    "Parents share their leave, often with different employers. Time can’t see the other’s share.",
    "The Court’s order wasn’t read in its own words, only summaries of it. How late parental leave may start wasn’t found, so the Window is 6 months.",
    "In the first 6 months the law gives 1 day of sick leave for every 26 worked. Here all 30 come at once.",
    "Annual leave must be given within 6 months of the year’s end. Time doesn’t check that, and never lets it lapse.",
    "After a stillbirth, or a miscarriage in the last three months, the leave is 6 weeks. Here it isn’t cut.",
    "The law gives the year’s Sickness and Bereavement leave whole. Time cuts them to a share for someone who leaves part-way through a Leave year.",
  ],
  forEachWorker: [
    "Shares parental leave with another employed parent: take the other’s share off their Maternity or Paternity leave with a negative Adjustment.",
    "Took Sickness earlier in the same 36 months: to hold them to the law’s 30 or 36 days, take what they used off each new Leave year with a negative Adjustment. Without it they only have more.",
    "Leaves part-way through a Leave year: give them the whole of that year’s Sickness and Bereavement leave, not a share, with an Adjustment.",
  ],
};
