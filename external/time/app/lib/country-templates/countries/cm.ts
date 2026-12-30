import type { CountryTemplate } from "../template.ts";

const checked = "2026-12-30";

/**
 * 2 more days for each 5 years’ service, to the last a Step may be at. Each
 * is a year sooner than the law’s, for the leave due when that year ends.
 */
const extraDays = Array.from({ length: 10 }, (_, index) => ({
  months: (5 * (index + 1) - 1) * 12,
  allowance: 20 + 2 * index,
}));

export const cameroon: CountryTemplate = {
  country: "CM",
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
          allowance: 18,
          steps: { countFrom: "reachedIn", list: extraDays },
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
          window: { opensWeeksBefore: 6, closes: { count: 14, unit: "weeks" } },
          mostBlocks: 1,
        },
      },
      paternity: {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "arrival",
          unit: "days",
          allowance: 3,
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
          unit: "days",
          proRate: false,
          gives: { allowance: 3, deadline: null, mostBlocks: 1 },
        },
      },
      marriage: {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "occasion",
          unit: "days",
          proRate: false,
          gives: {
            cases: [
              {
                name: "Their own marriage",
                allowance: 3,
                deadline: null,
                mostBlocks: 1,
              },
              {
                name: "Marriage of their child",
                allowance: 1,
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
      "A day and a half for each month of work, to take after a year’s service (arts. 89 and 92). Every day counts but Sundays and Holidays. 2 days more for each 5 years’ service (art. 90). Each Step is a year sooner than the law’s, as it counts for the leave due when that year ends. The Code never lets leave lapse while someone still works there, so here it’s kept for good.",
    sickness:
      "Recorded and not counted: the 6 months in the Code are how long the contract is held for one illness, or longer until someone replaces the Worker (art. 32). They aren’t a limit over a year.",
    maternity:
      "14 weeks, from 4 weeks before the expected date (art. 84). A baby who comes early doesn’t shorten them. The Window opens 2 weeks sooner, for a baby who comes late.",
    paternity:
      "For a birth to the Worker’s wife, by Decree 75/29. The Code leaves the days to it (art. 89).",
    bereavement:
      "For the death of a spouse, a child, or the Worker’s father or mother, by Decree 75/29.",
    marriage: "By Decree 75/29.",
  },
  sources: [
    {
      url: "https://faolex.fao.org/docs/pdf/cmr198304.pdf",
      what: "Law 92/007 of 14 August 1992, the Labour Code, Droit-Afrique’s copy in FAOLEX: arts. 1, 32, 84, 85 and 88 to 93",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.camerlex.com/les-modalites-dapplication-du-regime-des-permissions-exceptionnelles-dabsence-payees-11117/",
      what: "Decree 75/29 of 1975 on paid leave for family events, transcribed on a legal site: arts. 1 to 4",
      kind: "secondary",
      checked,
    },
    {
      url: "https://oiseaudumonde.blogspot.com/2017/12/modalites-dapplication-des-conges-payes.html",
      what: "Decree 75/28 of 1975 on Annual leave, transcribed on a blog with gaps: art. 1, days rounded up",
      kind: "secondary",
      checked,
    },
    {
      url: "https://www.fotouni.net/codefo/pdf/Conv-Collective-Nat-du-Commerce.pdf",
      what: "The national agreement for commerce, on a union’s site: art. 64, days for family events",
      kind: "secondary",
      checked,
    },
    {
      url: "https://www.ilo.org/fr/media/434831/download",
      what: "The International Labour Organization’s guide for workers in Cameroon: the days Decree 75/29 of 1975 gives for family events, and how leave adds up",
      kind: "secondary",
      checked,
    },
    {
      url: "https://www.droitsocialenpratique.com/comprendre-le-conge-pour-evenements-familiaux-en-droit-du-travail-camerounais/",
      what: "A labour law site on Decree 75/29: the 10 days a year, and proof within 45 days",
      kind: "secondary",
      checked,
    },
    {
      url: "https://wageindicator.org/fr-cm/travail-au-cameroun/droit-du-travail/responsabilites-familiales",
      what: "WageIndicator, April 2026: the same days for family events",
      kind: "secondary",
      checked,
    },
    {
      url: "https://www.cameroon-tribune.cm/article.html/81049/en.html/modernising-labour-code-ascertaining-application-too-",
      what: "Cameroon Tribune, September 2026: the Code of 1992 is still being revised",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    "The law pays for at most 10 days a year of leave for births, deaths and marriages together (art. 89). Here each has its own days, which can come to more. Beyond 10, the law lets the days come out of Annual leave or go unpaid.",
    "The days for a birth, a death and a marriage were read in a legal site’s transcription of Decree 75/29 of 1975, not in the Journal officiel.",
    "Leave for a birth, a death or a marriage is paid only if the Worker gives proof within 45 days (Decree 75/29, art. 3). Time doesn’t check that.",
    "One part of a split leave must be at least 12 days in a row (art. 90). Time doesn’t check that.",
    "Unpaid leave for workers’ education or union training, and an hour a day to breastfeed for 15 months after a birth, aren’t here (arts. 91 and 85).",
    "Civil servants, judges, the armed forces and others with a statute of their own aren’t under the Code (art. 1).",
    "National agreements for single industries can give more, and a decree can extend one to every employer in its industry (art. 53). The one for commerce gives 24 days of Annual leave a year, 5 when a spouse or parent dies and 4 for the Worker’s own marriage. No such decree was found, but one can’t be ruled out: check the agreement for each Account’s industry.",
    "The Code of 1992 was being revised in 2026. No new one was found in force.",
  ],
  forEachWorker: [
    "Leaves part-way through a Leave year: the law rounds their Annual leave up to a whole day (Decree 75/28, art. 1). Add what’s missing with an Adjustment.",
    "Worked for you before, with a break: set their Service date earlier by that time, as service counts whether or not it’s unbroken (art. 90).",
    "Is under 18: they earn 2 and a half days a month, so add 12 days of Annual leave with a Yearly addition. Its last Leave year is the one in which they turn 18.",
    "Is a mother with children of 6 or under at home: add 2 days of Annual leave for each child with a Yearly addition. Its last Leave year is the one in which that child turns 6. For a child born since the last Leave year ended, also add 2 days to the leave she takes this year with an Adjustment. It’s 1 day for each if her own leave is 6 days or fewer.",
    "Is ill because of the pregnancy or the birth, by a doctor’s certificate: add up to 6 weeks to her Maternity leave with an Adjustment that also makes its Window close later.",
    "Has her baby after the expected date: the weeks after the birth stay whole. Add the days it was late to her Maternity leave with an Adjustment.",
  ],
};
