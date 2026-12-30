import type { CountryTemplate } from "../template.ts";

const checked = "2026-12-30";

/** The Isle of Man’s statutory minimum, by its own Employment Act and regulations. */
export const isleOfMan: CountryTemplate = {
  country: "IM",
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
          allowance: 20,
          proRate: true,
          wholeFirstYear: false,
          wholeLastYearFrom: "first",
          accrual: "upfront",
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
        counting: { per: "none", unit: "days" },
      },
      maternity: {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "arrival",
          unit: "weeks",
          allowance: 52,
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
          allowance: 2,
          allowanceForSeveral: null,
          window: { opensWeeksBefore: 0, closes: { count: 2, unit: "months" } },
          mostBlocks: 1,
        },
      },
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
                name: "Death of a child under 18, or a stillbirth after 24 weeks",
                allowance: 2,
                deadline: { by: "finish", count: 1, unit: "years" },
                mostBlocks: 2,
              },
              {
                name: "Miscarriage before 24 weeks",
                allowance: 1,
                deadline: null,
                mostBlocks: null,
              },
              {
                name: "Death of someone else who depended on them",
                allowance: null,
                deadline: null,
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
    annual:
      "Four weeks, so 20 days for a five-day week. The employer may count bank holidays towards them: here Holidays come on top, more than the law asks.",
    sickness:
      "Recorded and not counted: no limit on sick leave was found in the sources read.",
    maternity:
      "26 weeks of ordinary leave and then 26 of additional leave, which has conditions. The sources read don’t say how early it may start, so the Window here is a wide one.",
    paternity:
      "One week, or two together, within 56 days of the birth. The Window is a few days longer, so that none are lost. It’s the same for twins.",
    bereavement:
      "For a child, since November 2025, taken together or as two separate weeks. For someone else who depended on them, the law gives reasonable time off without a figure, since April 2025.",
  },
  sources: [
    {
      url: "https://consult.gov.im/economic-development/annual-leave-and-rest-breaks/supporting_documents/Print%20Survey%20%20Annual%20Leave%20and%20Rest%20Breaks.pdf",
      what: "Government consultation, 2024: 4 weeks’ Annual leave, which may take in bank holidays",
      kind: "official",
      checked,
    },
    {
      url: "https://consult.gov.im/economic-development/annual-leave-and-rest-breaks/",
      what: "What came of it: no change to Annual leave is being taken forward",
      kind: "official",
      checked,
    },
    {
      url: "https://consult.gov.im/economic-development/family-leave-rights/supporting_documents/20220629%20Consultation%20on%20family%20leave%20rights.pdf",
      what: "Government consultation, 2022: up to 52 weeks’ maternity and 2 weeks’ paternity leave",
      kind: "official",
      checked,
    },
    {
      url: "https://www.legal500.com/intelligence/isle-of-man/employment-and-hr/employment-%26-labour-law-2018",
      what: "Legal 500, 2018: Annual, maternity, paternity and parental leave",
      kind: "secondary",
      checked,
    },
    {
      url: "https://www.iomtoday.co.im/womann/the-reality-of-parental-leave-in-the-isle-of-man-673144",
      what: "Isle of Man Today: paternity leave is one week or two together, the same for more than one baby",
      kind: "secondary",
      checked,
    },
    {
      url: "https://www.iomtoday.co.im/news/isle-of-man-government-confirms-new-parental-leave-rules-from-november-819732",
      what: "Isle of Man Today, August 2025: bereavement leave for parents, and shared parental leave, from 1 November 2025",
      kind: "secondary",
      checked,
    },
    {
      url: "https://motorsport.manxradio.com/news/isle-of-man-news/employment-rights-further-enhancements-come-into-force",
      what: "Manx Radio, April 2025: time off for dependants, in force from 1 April 2025",
      kind: "secondary",
      checked,
    },
    {
      url: "https://chambers.com/content/item/7823",
      what: "Appleby, on Chambers’ site, 2026: the rights of 2025, and the Employment (Amendment) Act 2026",
      kind: "secondary",
      checked,
    },
    {
      url: "https://www.iomtoday.co.im/news/business/isle-of-man-introduces-neonatal-and-carers-leave-with-new-law-920931",
      what: "Isle of Man Today, June 2026: the Act of 2026, which needs regulations before it gives any leave",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    "The Employment Act 2006, the Annual Leave Regulations 2007 and the other regulations couldn’t be opened: the government’s sites refused us. The amounts here for Annual, maternity and paternity leave are from its consultation papers, and those for bereavement leave from press reports. Check them against the law before relying on them.",
    "For the same reason it isn’t known what carries over, or what someone who leaves partway through a Leave year is due. Here all unused leave carries over for a year, and a leaver has the whole year’s, so that nothing is lost.",
    "Your contracts may set another Leave year. Here it runs from each Worker’s Start date.",
    "Paternity leave needs 26 weeks’ service, by a guide of 2018, and other rights may have conditions too. Here everyone has them.",
    "Leave for a baby in neonatal care and for carers has a law, the Employment (Amendment) Act 2026, but it gives nothing until regulations are made, and none were found.",
    "Shared parental leave of up to 50 weeks, adoption leave, and 18 weeks’ unpaid leave for the parent of a disabled child aren’t in this Policy. Give each a Type of its own.",
    "No leave to marry was found in the sources read.",
  ],
  forEachWorker: [
    "Works part of the week: check that their Annual leave comes to four of their own weeks, and add the rest with a Yearly addition.",
    "Shares their leave with the other parent: record the shared leave under a Type of its own.",
  ],
};
