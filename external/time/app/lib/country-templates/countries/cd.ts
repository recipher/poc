import type { CountryTemplate } from "../template.ts";

const checked = "2026-12-30";

/**
 * A day more for each 5 years’ service, to the last a Step may be at. Each is
 * a year sooner than the law’s, for the leave due when that year ends.
 */
const extraDays = Array.from({ length: 10 }, (_, index) => ({
  months: (5 * (index + 1) - 1) * 12,
  allowance: 13 + index,
}));

export const congoKinshasa: CountryTemplate = {
  country: "CD",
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
          allowance: 12,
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
          window: { opensWeeksBefore: 8, closes: { count: 14, unit: "weeks" } },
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
                name: "Death of a spouse, or a parent or child by blood or marriage",
                allowance: 4,
                deadline: null,
                mostBlocks: 1,
              },
              {
                name: "Death of a grandparent, grandchild, brother or sister, by blood or marriage",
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
                allowance: 2,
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
      "1 day for each whole month of work, to take after a year’s service, and 1 more for each 5 years with the employer (arts. 140 and 141). Every day counts but Sundays and Holidays (art. 7). Each Step is a year sooner than the law’s, as it counts for the leave due when that year ends. Up to half of a year’s leave may be put off within 2 years, but the Code names no day when it lapses, so the Carry-over never ends.",
    sickness:
      "Recorded and not counted: after 6 months without a break the employer may end the contract (art. 60). That’s for one illness, not a limit over a year.",
    maternity:
      "14 weeks in a row: 6 before the birth and up to 8 after it (art. 130). It’s hers whether or not the child lives. The Window is wider, for a baby who comes early or late.",
    paternity:
      "For a birth to the Worker’s wife, not split (art. 146). The Code doesn’t say by when to take it.",
    bereavement:
      "Leave for a relative by blood or marriage in the first or second degree, not split (art. 146).",
    marriage: "Not split (art. 146).",
  },
  sources: [
    {
      url: "https://legalrdc.com/wp-content/uploads/2019/12/Code_du_travail_LegalRDC-1.pdf",
      what: "Law 015/2002 of 16 October 2002, the Labour Code, as changed in 2016, on a legal site: arts. 1, 7, 60, 129, 130, 132, 140 to 146 and 289",
      kind: "statute",
      checked,
    },
    {
      url: "https://faolex.fao.org/docs/pdf/cng237403.pdf",
      what: "Law 16/010 of 15 July 2016, the Journal officiel, in FAOLEX: it changes arts. 1, 7, 121 and 129, and none on the length of leave",
      kind: "statute",
      checked,
    },
    {
      url: "https://cnss.cd/wp-content/uploads/2020/12/Les-Codes-Larcier-t.IV-Droit-du-Travail-et-de-la-Securite-sociale.pdf",
      what: "The social security fund’s copy of a 2003 book of labour law: arts. 130, 140, 141, 146 and 287, and the national agreement of 1995, art. 24, never put in the Journal officiel",
      kind: "official",
      checked,
    },
    {
      url: "https://faolex.fao.org/docs/pdf/cng207540.pdf",
      what: "Law 16/009 of 15 July 2016 on social security, in FAOLEX: maternity pay for 14 weeks, and 3 more for illness",
      kind: "statute",
      checked,
    },
    {
      url: "https://africapaierh.com/juridique/les-conges-payes-en-republique-democratique-du-congo/",
      what: "A payroll site, updated in November 2026: still 1 day a month",
      kind: "secondary",
      checked,
    },
    {
      url: "https://www.lobjectif.net/rdc-vers-un-code-du-travail-plus-juste-et-moderne",
      what: "L’Objectif: a bill to change the Code, tabled on 28 May 2025",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    "A national agreement between employers and unions gives more. It binds the employers who belong to the bodies that signed it, or who joined it since, and they owe it to all their Workers, in a union or not (arts. 286 and 289). The one of 1995 gives a day and a half of Annual leave a month and 2 days for each 5 years, 3 Working days for the Worker’s own marriage, 6 when a spouse, parent or child dies, and 4 when a spouse’s parent does (art. 24). A newer one of 2006 couldn’t be opened. No order was found extending either to everyone, so this Policy has the Code’s days. If it binds you, set its days for all three Types.",
    "The employer must pay for at most 15 Working days a year of leave for births, deaths and marriages (art. 146). Time doesn’t count them together.",
    "Leave must start within 6 months of the date it falls due, and only half of it may be put off (art. 140). Time doesn’t check that. The Code names no day when it lapses, so here it never does.",
    "Two half-hour breaks a day to breastfeed aren’t here (art. 132).",
    "Judges, career civil servants, the armed forces and the police aren’t under the Code (art. 1).",
    "A bill to change the Code was tabled in May 2025. No sign was found that it has passed.",
  ],
  forEachWorker: [
    "Is under 18: they earn a day and a half a month, so add 6 days of Annual leave with a Yearly addition. Its last Leave year is the one in which they turn 18.",
    "Worked for an employer this one took over from: set their Service date to when they started there, as that service counts (art. 141).",
    "Falls ill during Annual leave: days of illness don’t use it (art. 141). Record them as Sickness instead.",
    "Is pregnant and her health is at risk, by a doctor’s certificate: she may stop work sooner (art. 129). Record it as Sickness.",
    "Is ill because of the pregnancy or the birth, by a doctor’s certificate: social insurance pays for up to 3 weeks more. Add them to her Maternity leave with an Adjustment that also makes its Window close later.",
    "Has her baby after the expected date: the Code doesn’t say if the 8 weeks after the birth stay whole. To keep them so, add the days it was late to her Maternity leave with an Adjustment.",
  ],
};
