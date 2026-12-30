import type { CountryTemplate } from "../template.ts";

const checked = "2026-12-30";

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
          scalesUp: true,
          wholeFirstYear: false,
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
          window: { opensWeeksBefore: 14, closes: { count: 1, unit: "years" } },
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
          window: { opensWeeksBefore: 0, closes: { count: 6, unit: "months" } },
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
                deadline: { by: "finish", count: 56, unit: "weeks" },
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
      "Four weeks, so 20 days for a five-day week and 24 for six. The employer may count Holidays towards them: here they come on top, more than the law asks. Someone who leaves is owed the share they’ve earned.",
    sickness:
      "Recorded and not counted: no limit on sick leave was found in the sources read.",
    maternity:
      "26 weeks of ordinary leave and then 26 of additional leave, which needs 26 weeks’ service by the 14th week before the baby is due. It may start 11 weeks before that week. The Window opens 2 weeks sooner than that, for a baby who comes late.",
    paternity:
      "One week, or two together, within 56 days of the birth, or of the week the baby was due if it comes early. The Window is longer, so that an early birth loses nothing. It’s the same for twins.",
    bereavement:
      "For a child, since November 2025, taken together or as two separate weeks within 56 weeks. For someone else who depended on them, the law gives reasonable time off without a figure, since April 2025.",
  },
  sources: [
    {
      url: "https://mirs.org.im/holidays/",
      what: "Manx Industrial Relations Service: 4 weeks’ Annual leave, what carries over and what a leaver is owed",
      kind: "official",
      checked,
    },
    {
      url: "https://www.mirs.org.im/media/yenlvwih/holidays-and-holiday-pay-july-2020_compressed.pdf",
      what: "The same service’s guide to Annual leave, July 2020: the first year, leavers and carrying over",
      kind: "official",
      checked,
    },
    {
      url: "https://www.mirs.org.im/media/zoedadlo/a-guide-to-maternity-rights-july-2022_compressed-1.pdf",
      what: "Its guide to maternity rights, July 2022: 26 and 26 weeks, from 11 weeks before the due week",
      kind: "official",
      checked,
    },
    {
      url: "https://www.mirs.org.im/media/w5df34vg/paternity-rights-guide-march-2019_compressed.pdf",
      what: "Its guide to paternity rights, March 2019: 56 days, and early births",
      kind: "official",
      checked,
    },
    {
      url: "https://www.mirs.org.im/media/we4bj4fx/parental-bereavement-leave-guide-october-2025.pdf",
      what: "Its guide to parental bereavement leave, October 2025: 2 weeks, or 1 for a miscarriage, within 56 weeks",
      kind: "official",
      checked,
    },
    {
      url: "https://www.mirs.org.im/media/rfvnzbph/iom-employment-rights-guide-november-2025-final-251125_compressed.pdf",
      what: "The Employment Rights Guide, November 2025: every right in short",
      kind: "official",
      checked,
    },
    {
      url: "https://www.dataguidance.com/sites/default/files/employmentact2006_1.pdf",
      what: "Employment Act 2006, an older edition on a private site, from before the changes of 2024: ss.79 to 81 and 90",
      kind: "secondary",
      checked,
    },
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
    "The regulations on Annual, maternity, paternity and bereavement leave couldn’t be opened, and the Employment Act 2006 was read in an older edition. The amounts here are from the guides of the Manx Industrial Relations Service. Check them against the law before relying on them.",
    "The law carries Annual leave over only for someone who couldn’t take it because of family leave or sickness. Here all unused leave carries over for a year, so that they lose nothing.",
    "In the first year the law lets Annual leave build up month by month. Here it can all be taken from the start.",
    "Your contracts may set another Leave year. Here it runs from each Worker’s Start date.",
    "Paternity leave needs 26 weeks’ service by the 15th week before the baby is due, and other rights may have conditions too. Here everyone has them.",
    "Leave for a baby in neonatal care and for carers has a law, the Employment (Amendment) Act 2026, but it gives nothing until regulations are made, and none were found.",
    "Shared parental leave of up to 50 weeks, adoption leave, and 18 weeks’ unpaid leave for the parent of a disabled child aren’t in this Policy. Give each a Type of its own.",
    "No leave to marry was found in the sources read.",
  ],
  forEachWorker: [
    "Shares their leave with the other parent: record the shared leave under a Type of its own.",
  ],
};
