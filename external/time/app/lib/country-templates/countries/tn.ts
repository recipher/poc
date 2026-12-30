import type { CountryTemplate } from "../template.ts";

const checked = "2026-12-30";

export const tunisia: CountryTemplate = {
  country: "TN",
  version: 1,
  lawAsOf: "2027-01-01",
  grade: "fits",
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
          unit: "calendarDays",
          dayCount: { days: "exceptHolidaysAndRestDay", restDay: 7 },
          allowance: 12,
          steps: {
            countFrom: "reachedIn",
            list: [
              { months: 60, allowance: 13 },
              { months: 120, allowance: 14 },
              { months: 180, allowance: 15 },
              { months: 240, allowance: 16 },
              { months: 300, allowance: 17 },
              { months: 360, allowance: 18 },
            ],
          },
          accrual: "monthly",
          waitingPeriod: "none",
          carryOver: {
            tiers: [{ cap: "unlimited", expiryMonths: null }],
            deficitCarries: false,
            protectedBy: [],
          },
          schedulingRules: [
            {
              kind: "requirement",
              id: "six-days",
              length: { amount: 6, unit: "days" },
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
          allowance: 107,
          allowanceForSeveral: 138,
          window: { opensWeeksBefore: 7, closes: { count: 5, unit: "months" } },
          mostBlocks: 2,
        },
      },
      paternity: {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "arrival",
          unit: "days",
          allowance: 7,
          allowanceForSeveral: 10,
          window: { opensWeeksBefore: 0, closes: { count: 5, unit: "weeks" } },
          mostBlocks: null,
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
                name: "Death of a spouse, parent or child",
                allowance: 3,
                deadline: null,
                mostBlocks: 1,
              },
              {
                name: "Death of a brother, sister, grandparent or grandchild",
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
                allowance: 3,
                deadline: null,
                mostBlocks: 1,
              },
              {
                name: "Marriage of a child",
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
      "A day for each month of work in the calendar year, 12 Working days within 15, and one more a year for every 5 years’ service, up to 18 (arts. 113, 115 and 116). It’s counted Monday to Saturday, as the law does, so that a full week of leave uses 6. If the rest day isn’t Sunday, change it.",
    sickness:
      "Recorded and not counted: the Labour Code sets no limit on sick leave. An illness suspends the contract (art. 20).",
    maternity:
      "Up to 15 days in the last month of pregnancy, and 3 months from the birth, or 4 with twins (arts. 3 and 4 of Law 2024-44). 92 days is the most 3 months can hold, and 123 the most 4 can. The Window opens sooner than the last month, for a baby who comes late.",
    paternity:
      "7 days within 30 days of the birth, or 10 with twins (art. 5 of Law 2024-44). The law doesn’t say which days count, so Working days are used here.",
    bereavement:
      "From the framework collective agreement of 1973 (art. 31), counted Monday to Saturday. It names a son, read here as any child.",
    marriage:
      "From the framework collective agreement of 1973 (art. 31), counted Monday to Saturday.",
  },
  sources: [
    {
      url: "https://www.justice.gov.tn/fileadmin/medias/references_juridiques/codes_juridiques/travailFr.pdf",
      what: "Labour Code, the Official Printing Office’s edition of 2016, in French, on the Ministry of Justice’s site: arts. 20, 38, 64 and 113 to 118",
      kind: "statute",
      checked,
    },
    {
      url: "http://www.humanforcetunisie.com/Bibli/convention-collective-cadre.php",
      what: "The framework collective agreement of 1973 as amended, an unofficial copy, in French: arts. 2 and 31",
      kind: "statute",
      checked,
    },
    {
      url: "https://paie-tunisie.com/387/fr/176/publications/convention-collective-cadre",
      what: "The same agreement in a second unofficial copy, with the same days: art. 31",
      kind: "statute",
      checked,
    },
    {
      url: "https://a-mla.org/sites/default/files/amla-import/Microsoft%20Word%20-%20Ctrav.doc_0.pdf",
      what: "Labour Code, the Official Printing Office’s edition of 2010, in French, on a legal library’s site: arts. 20, 37, 38, 64, 95 and 113 to 129",
      kind: "statute",
      checked,
    },
    {
      url: "https://arp.tn/document/download/103330",
      what: "Law 2024-44 on maternity and paternity leave, the Official Gazette of 12 August 2024, in Arabic, on parliament’s site: whole",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.leconomistemaghrebin.com/2026/10/06/conges-maternite-paternite-tunisie/",
      what: "October 2026: Law 2024-44 is still the one in force",
      kind: "secondary",
      checked,
    },
    {
      url: "https://wageindicator.org/fr-tn/travail-en-tunisie/droit-du-travail/conge-annuel-et-vacances",
      what: "WageIndicator: 12 Working days a year, by the Labour Code as amended up to 2017",
      kind: "secondary",
      checked,
    },
    {
      url: "https://www.tanitjobs.com/blog/1361/conges-evenements-familiaux-tunisie-tes-droits/",
      what: "Guide: leave for a marriage or a death comes from collective agreements",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    "The Labour Code names no leave for a marriage or a death. The days here are from the framework collective agreement of 1973, which covers permanent Workers everywhere but on farms, and an approved agreement binds every employer it covers (art. 38). It was read in unofficial copies, not in the Official Gazette. The agreement for your sector may give more.",
    "The Labour Code was read in its editions of 2010 and 2016. No later change to Annual leave was found.",
    "Annual leave is usually given from June to October (art. 117), and the law doesn’t say what becomes of days left at the end of the year. Here it can be taken as it’s earned, and what’s left carries over for good.",
    "On a farm, Annual leave comes after 6 months’ service and is counted in the days normally worked there (arts. 123 to 125).",
    "After Maternity leave, a mother may ask for 1 to 4 months more, which the employer may refuse (art. 6 of Law 2024-44). An hour a day to breastfeed isn’t here either (art. 8), nor the agreement’s day for a child’s circumcision.",
    "Law 2024-44 covers Workers declared to the social security fund, the CNSS (art. 1).",
  ],
  forEachWorker: [
    "Is under 18 on 31 December: they earn 2 days a month, so add 12 days of Annual leave with a Yearly addition. Its last Leave year is the one before they turn 18.",
    "Is 18 to 20 on 31 December: they earn a day and a half a month, so add 6 days of Annual leave with a Yearly addition, from the Leave year in which they turn 18 to the one in which they turn 20.",
    "Joins in a year in which they’re under 21 on 31 December, and asks for it: they may have the whole year’s Annual leave whatever their service, with no pay for the days not yet earned (art. 113). Add those days with an Adjustment.",
    "Has a baby who is premature, has a disability, or has a birth defect that needs care: she’s due 4 months from the birth, so add 31 days to her Maternity leave with an Adjustment. For the father, add 3 days to his Paternity leave.",
    "Has a stillborn baby: she has a month from the birth, and the father 3 days, of the leave Time shows (arts. 4 and 5 of Law 2024-44).",
    "Is still ill after the birth, by a doctor’s certificate: the Labour Code adds 15 days each time (art. 64). Add them to her Maternity leave with an Adjustment that also makes its Window close later.",
  ],
};
