import type { CountryTemplate } from "../template.ts";

const checked = "2026-12-30";

export const benin: CountryTemplate = {
  country: "BJ",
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
          dayCount: { days: "exceptHolidaysAndRestDay", restDay: 7 },
          allowance: 24,
          steps: {
            countFrom: "reachedIn",
            list: [
              { months: 228, allowance: 26 },
              { months: 288, allowance: 28 },
              { months: 348, allowance: 30 },
            ],
          },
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
        counting: { per: "none", unit: "days" },
      },
      maternity: {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "arrival",
          unit: "weeks",
          allowance: 14,
          allowanceForSeveral: null,
          window: {
            opensWeeksBefore: 10,
            closes: { count: 18, unit: "weeks" },
          },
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
      "2 “jours ouvrables” a month, which the Code defines as every day but the weekly rest day and Holidays (art. 158). A full week of leave uses 6. Two, 4 and 6 days more come after 20, 25 and 30 years. They start here in the Leave year that ends with those years, as its leave is taken after it. Leave is taken once a year is done, in the 12 months that follow (arts. 160 and 161). Someone who leaves is paid for what they’ve earned, even in their first year (art. 163).",
    sickness:
      "Recorded and not counted: the Code sets no days of leave. A certified illness suspends the contract for up to 6 months, and longer until the Worker is replaced (art. 35).",
    maternity:
      "6 weeks before the due date and 8 after the birth (art. 170). The Window opens earlier and closes later than that, for an early birth or the 4 weeks more that illness may bring.",
  },
  sources: [
    {
      url: "https://preprodmtfp.gouv.bj/pprod-sitewebapi/storage/docs/2411050055-881pdf.pdf",
      what: "The labour ministry’s compilation of labour law, in French: the Labour Code, Law 98-004 of 27 January 1998, arts. 35, 131, 136, 158 to 164 and 170 to 173, and the general collective agreement of 30 December 2005, arts. 22, 50 to 54 and 84",
      kind: "statute",
      checked,
    },
    {
      url: "https://anssfd.bj/wp-content/uploads/2023/12/Benin-Code-du-travail.pdf",
      what: "Another copy of the Labour Code, on a public agency’s site: arts. 158 and 170",
      kind: "statute",
      checked,
    },
    {
      url: "https://wageindicator.org/fr-bj/travail-au-benin/droit-du-travail/conge-annuel-et-vacances/",
      what: "WageIndicator, April 2026: the same Annual leave",
      kind: "secondary",
      checked,
    },
    {
      url: "https://wageindicator.org/fr-bj/travail-au-benin/droit-du-travail/responsabilites-familiales/",
      what: "WageIndicator, April 2026: no paternity leave in the law, and the agreement’s days for family events",
      kind: "secondary",
      checked,
    },
    {
      url: "https://balavocats.com/code-travail-benin-reforme-employeurs-salaries/",
      what: "A Cotonou law firm on reforms of 2025, with 3 days’ paternity leave: it names no law",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    "The Code gives no leave of its own for a birth, a marriage or a death. It only keeps up to 10 days a year that an employer grants for them from being taken off Annual leave (art. 159).",
    "The general collective agreement of 2005 has days for them: 3 for a birth, 3 for the Worker’s marriage and 1 for a child’s, brother’s or sister’s, 3 for the death of a spouse, parent or child, and 2 for a brother’s, sister’s or parent-in-law’s (art. 54). No order was found that makes it binding on every private employer. If it binds you, turn those Types on in this Policy.",
    "One law firm says that a reform of 2025 gives fathers 3 days within 15 days of the birth. It names no law, and none was found. WageIndicator’s page of April 2026 says the law has no paternity leave.",
    "For someone in work, leave runs out after 3 years only if the employer offered the chance to take it (art. 163). Here it never lapses.",
    "An hour a day to breastfeed for 15 months, unpaid leave of up to 15 days a year for training, sport or union meetings aren’t here.",
  ],
  forEachWorker: [
    "Is a woman with children under 15: add 2 days of Annual leave with a Yearly addition for each child if she’s under 21, or for each from the fourth if she’s older (art. 158). Its last Leave year is the one in which that child turns 15, or she turns 21 for the first three. For a child born since the last Leave year ended, also add the 2 days to the leave she takes this year with an Adjustment.",
    "Is under 18: they’re due 30 days if they ask. Add 6 days of Annual leave with a Yearly addition. Its last Leave year is the one in which they turn 18.",
    "Is under 21 and asks for leave before it’s earned: the law gives it, 30 days for those under 18 and 24 for the rest, though only what they’ve earned is paid. Approve it, though Time shows it as more than they have.",
    "Has their weekly rest on another day than Sunday: put them on a Policy of their own that inherits from this one, with that day as the rest day.",
    "Is ill from the pregnancy or birth: add up to 4 weeks to her Maternity leave with an Adjustment.",
    "Has her baby after the due date: she keeps the whole 8 weeks after the birth. Add any she’s short of with an Adjustment.",
  ],
};
