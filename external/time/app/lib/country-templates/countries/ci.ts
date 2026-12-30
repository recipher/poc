import type { CountryTemplate } from "../template.ts";

const checked = "2026-12-30";

export const coteDIvoire: CountryTemplate = {
  country: "CI",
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
          allowance: 27,
          steps: {
            countFrom: "reachedIn",
            list: [
              { months: 48, allowance: 28 },
              { months: 108, allowance: 29 },
              { months: 168, allowance: 30 },
              { months: 228, allowance: 32 },
              { months: 288, allowance: 34 },
              { months: 348, allowance: 35 },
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
          allowanceForSeveral: 16,
          window: { opensWeeksBefore: 9, closes: { count: 19, unit: "weeks" } },
          mostBlocks: 1,
        },
      },
      paternity: {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "arrival",
          unit: "calendarDays",
          dayCount: { days: "exceptHolidaysAndRestDay", restDay: 7 },
          allowance: 2,
          allowanceForSeveral: null,
          window: { opensWeeksBefore: 0, closes: { count: 1, unit: "months" } },
          mostBlocks: 1,
        },
      },
      bereavement: {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "occasion",
          unit: "calendarDays",
          dayCount: { days: "exceptHolidaysAndRestDay", restDay: 7 },
          proRate: false,
          gives: {
            cases: [
              {
                name: "Death of a spouse, child or parent",
                allowance: 5,
                deadline: null,
                mostBlocks: 1,
              },
              {
                name: "Death of a brother, sister or parent-in-law",
                allowance: 2,
                deadline: null,
                mostBlocks: 1,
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
          unit: "calendarDays",
          dayCount: { days: "exceptHolidaysAndRestDay", restDay: 7 },
          proRate: false,
          gives: {
            cases: [
              {
                name: "Their own marriage",
                allowance: 4,
                deadline: null,
                mostBlocks: 1,
              },
              {
                name: "Marriage of a child, brother or sister",
                allowance: 2,
                deadline: null,
                mostBlocks: 1,
              },
            ],
          },
        },
      },
    },
  },
  about: {
    annual:
      "2.2 “jours ouvrables” a month (art. 25.1), counted Monday to Saturday, so that a full week of leave uses 6. A year makes 26.4, and a decree of 1998 rounds a part of a day up (art. 5). One to 8 days more come after 5, 10, 15, 20, 25 and 30 years (art. 25.2). The extra days start here in the Leave year that ends with those years, as its leave is taken after it. Leave is taken after a full year’s service, within the 12 months that follow (arts. 25.4 and 25.5). Someone who leaves is paid for what they’ve earned, even in their first year (art. 25.8).",
    sickness:
      "Recorded and not counted: the Code sets no days of leave. A certified illness suspends the contract for up to 6 months, or 12 for a long-term illness, and longer until the Worker is replaced (art. 16.7).",
    maternity:
      "6 weeks before the due date and 8 after the birth, or 10 after a multiple birth (art. 23.6). The Window opens earlier and closes later than that, for an early birth or the 3 weeks more that illness may bring.",
    paternity:
      "2 days for the birth of a child, from the Code’s leave for family events (art. 25.12). It names no separate paternity leave. It sets no dates for these days, so the Window here is a wide one.",
    bereavement: "Counted Monday to Saturday (art. 25.12).",
    marriage: "Counted Monday to Saturday (art. 25.12).",
  },
  sources: [
    {
      url: "https://www.uvci.online/portail/externes/documents/textes_officiels/Le_code_du_travail_ivoirien_-_20251.pdf",
      what: "A public university’s compilation of 2025, in French: the Code, the interprofessional agreement of 1977 (art. 69) and the order of 3 January 1978 that extends it",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.fratmat.info/article/2641301/politique/communique-du-conseil-des-ministre-du-mercredi-15-avril-2026",
      what: "The government’s communiqué of 15 April 2026: the eleven decrees by name",
      kind: "secondary",
      checked,
    },
    {
      url: "https://www.economie-ivoirienne.ci/sites/default/files/sites/default/files/inline-files/Loi%20n%C2%B0%202015-532%20du%2020%20juillet%202015%20portant%20code%20du%20Travail.pdf",
      what: "Labour Code, Law 2015-532, on the economy ministry’s portal, in an unofficial compilation of 2021 with its decrees, in French: arts. 16.7, 23.6, 25.1 to 25.12, and Decree 98-39 on paid leave",
      kind: "statute",
      checked,
    },
    {
      url: "https://faolex.fao.org/docs/pdf/ivc210897.pdf",
      what: "Law 2015-532 in the Official Journal of 14 September 2015: arts. 23.6, 25.1, 25.2 and 25.12",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.economie-ivoirienne.ci/sites/default/files/sites/default/files/inline-files/Ordonnance%20n%C2%B02021-902%20du%2022%20d%C3%A9cembre%202021%20modifiant%20la%20loi%20n%C2%B02015-532%20du%2020%20juillet%202015%20portant%20Code%20du%20travail.pdf",
      what: "Order 2021-902 of 22 December 2021 in the Official Journal: the new art. 25.2",
      kind: "statute",
      checked,
    },
    {
      url: "https://projet-sde.com/wp-content/uploads/2026/03/Le-code-du-travail-ivoirien-2025.pdf",
      what: "An unofficial consolidation of 2025, in French: art. 25.12 unchanged, and Decree 98-39 still in it",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.koaci.com/article/2026/04/15/cote-divoire/societe/cote-divoire-code-du-travail-le-gouvernement-adopte-11-decrets-cles-pour-moderniser-et-transformer-le-monde-de-lemploi_195869.html",
      what: "KOACI, April 2026: the subjects of eleven new decrees under the Code, none of them leave",
      kind: "secondary",
      checked,
    },
    {
      url: "https://africapaierh.com/juridique/code-du-travail-cote-divoire/",
      what: "A payroll site’s summary of the law in October 2026: the same Annual leave and 10 days for family events",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    "The leave for family events is at most 10 days a year in all, and starts after 6 months with the employer (art. 25.12). Here each event has its own days, from the first day of work.",
    "A baptism, a first communion and moving house give a day each. They aren’t in this Policy: give them a Type of their own, if you wish.",
    "An event away from the place of work adds 2 days’ unpaid travel, or 3 beyond 400 kilometres. For other relatives, the employer may give unpaid days, and needn’t.",
    "Annual leave is to be taken within the 12 months after it’s earned, or put off by agreement. Nothing read says that it’s lost, so here it never lapses.",
    "The interprofessional agreement of 1977 was extended in 1978 to every employer in most trades. It gives the same days for family events as the Code, but more Annual leave to a few Workers (its art. 69): see what to do for each Worker.",
    "Eleven decrees of April 2026 under the Code weren’t opened. The government names their subjects, and leave isn’t one.",
    "Unpaid time off that an employer agrees to, such as to bring up a child, and an hour a day to breastfeed for 15 months, aren’t here.",
  ],
  forEachWorker: [
    "Cares for children under 15: add 2 days of Annual leave with a Yearly addition for each child, for a Worker under 21 at the Leave year’s end. For one who is older, add them for each child from the fourth (art. 25.2). The age of 15 is a decree’s of 1998: the Code gives none. Its last Leave year is the one in which that child turns 15, or the Worker turns 21 for the first three. For a child born since the last Leave year ended, also add the 2 days to the leave they take this year with an Adjustment.",
    "Has the national medal of honour for work: add a day of Annual leave with a Yearly addition.",
    "Has worked 50 hours a week or more for the past year, and has 5 years’ service: add a day of Annual leave with a Yearly addition (art. 69 of the agreement of 1977).",
    "Was recruited abroad on an expatriate contract: they earn 5 calendar days a month, and 6 after their second stay (art. 69 of the agreement of 1977). Give them a Policy of their own.",
    "Lives where they work as a guard and must be there 24 hours a day: add 12 days of Annual leave with a Yearly addition, for the law’s 2 more weeks.",
    "Has their weekly rest on another day than Sunday: put them on a Policy of their own that inherits from this one, with that day as the rest day.",
    "Is under 18 and asks for leave before it’s earned: the law lets them take 24 days, though only what they’ve earned is paid. Approve it, though Time shows it as more than they have.",
    "Is ill from the pregnancy or birth: add up to 3 weeks to her Maternity leave with an Adjustment.",
    "Has her baby after the due date: she keeps 8 weeks after the birth, or 10 with two or more. Add any she’s short of with an Adjustment.",
    "Has a newborn who stays in hospital: add the stay, up to 12 months, to her Maternity leave with an Adjustment that also makes its Window close later.",
  ],
};
