import type { CountryTemplate } from "../template.ts";

const checked = "2026-12-30";

export const morocco: CountryTemplate = {
  country: "MA",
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
          allowance: 18,
          steps: {
            countFrom: "reachedIn",
            list: [
              { months: 60, allowance: 19.5 },
              { months: 120, allowance: 21 },
              { months: 180, allowance: 22.5 },
              { months: 240, allowance: 24 },
              { months: 300, allowance: 25.5 },
              { months: 360, allowance: 27 },
              { months: 420, allowance: 28.5 },
              { months: 480, allowance: 30 },
            ],
          },
          proRate: false,
          accrual: "monthly",
          waitingPeriod: {
            length: 6,
            unit: "months",
            variant: "creditedAtEnd",
          },
          carryOver: {
            tiers: [{ cap: "unlimited", expiryMonths: 24 }],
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
          window: { opensWeeksBefore: 9, closes: { count: 15, unit: "weeks" } },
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
                name: "Death of a spouse, child, stepchild, grandchild, parent or grandparent",
                allowance: 3,
                deadline: null,
                mostBlocks: null,
              },
              {
                name: "Death of a sibling, or a spouse’s sibling, parent or grandparent",
                allowance: 2,
                deadline: null,
                mostBlocks: null,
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
          unit: "days",
          proRate: false,
          gives: {
            cases: [
              {
                name: "Their own marriage",
                allowance: 4,
                deadline: null,
                mostBlocks: null,
              },
              {
                name: "The marriage of a child or stepchild",
                allowance: 2,
                deadline: null,
                mostBlocks: null,
              },
            ],
          },
        },
      },
    },
  },
  about: {
    annual:
      "A day and a half for each month of service, to take after 6 months, and a day and a half more a year for every 5 years, up to 30 (arts. 231 and 232). The law counts days of actual work, without the weekly rest, but takes a month as 26 of them, a six-day week (arts. 236 and 238). An employer who counts Saturdays as well can set calendar days except Holidays and the rest day.",
    sickness:
      "Recorded and not counted: the law sets no amount of leave. Someone away for more than 180 days in a row within 365 may be treated as having resigned, which limits how long the job is kept (art. 272).",
    maternity:
      "14 weeks, 7 of them from before the due date and at least 7 after the birth (arts. 152 to 154). The Window opens 2 weeks sooner, for a baby who comes late.",
    paternity:
      "3 days within a month of the birth, in one go or split as the two agree (art. 269). The law doesn’t say which days count, so Working days are used here.",
    bereavement:
      "The law doesn’t say which days count, so Working days are used here (art. 274). Not all of them must be paid to someone who isn’t paid by the month (art. 276).",
    marriage:
      "The law doesn’t say which days count, so Working days are used here (art. 274). Not all of them must be paid to someone who isn’t paid by the month (art. 276).",
  },
  sources: [
    {
      url: "https://adala.justice.gov.ma/api/uploads/2026/09/18/%D8%B8%D9%87%D9%8A%D8%B1%20%D8%B4%D8%B1%D9%8A%D9%81%20%D8%B1%D9%82%D9%85%201.03.194%20%D8%A8%D8%AA%D9%86%D9%81%D9%8A%D8%B0%20%D8%A7%D9%84%D9%82%D8%A7%D9%86%D9%88%D9%86%20%D8%B1%D9%82%D9%85%2065.99%20%D8%A7%D9%84%D9%85%D8%AA%D8%B9%D9%84%D9%82%20%D8%A8%D9%85%D8%AF%D9%88%D9%86%D8%A9%20%D8%A7%D9%84%D8%B4%D8%BA%D9%84(%20%D8%AA%D8%AD%D8%AF%D9%8A%D8%AB%201)-1789723578772.pdf",
      what: "Labour Code, the Ministry of Justice’s edition as of 16 July 2026, in Arabic: arts. 4, 152 to 165, 231 to 252 and 267 to 277",
      kind: "statute",
      checked,
    },
    {
      url: "https://erh.ma/blog/reforme-code-travail-maroc-2026/",
      what: "A blog of July 2026: a bill for 21 days, still to be voted on",
      kind: "secondary",
      checked,
    },
    {
      url: "https://www.wipo.int/wipolex/en/legislation/details/7371",
      what: "Labour Code, Law 65-99, as first published, in French, on WIPO Lex: arts. 4, 32, 152 to 159, 205, 206, 231 to 257 and 269 to 277",
      kind: "statute",
      checked,
    },
    {
      url: "https://fr.hespress.com/494464-plf-2027-vers-un-nouvel-encadrement-du-teletravail-et-des-emplois-emergents.html",
      what: "October 2026: Law 032.26 completed art. 193, on security guards’ hours, and a wider reform is planned from 2027",
      kind: "secondary",
      checked,
    },
    {
      url: "https://www.demarchesmaroc.com/conge-paternite",
      what: "Guide: still 3 days for fathers in the private sector, and 15 only for civil servants",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    "The Labour Code was read as first published, and in the Ministry of Justice’s Arabic edition of July 2026. None of its changes touch these amounts.",
    "A wider reform of the Labour Code is planned. Press reports don’t agree on when, and no text in the Official Bulletin was found. Check it before relying on these amounts for long.",
    "Annual leave may be split only if both agree, and one part is then at least 12 days with 2 rest days in it (art. 240). Approvers watch it.",
    "A mother who gives 15 days’ notice may stay away unpaid to raise her child, for up to 90 days, and for a year if the employer agrees (art. 156). Give it a Type of its own.",
    "2 days for a child’s circumcision, 2 for an operation on a spouse or a dependent child, and time off for exams, sports competitions and council meetings aren’t here: give them a Type of their own (arts. 274, 275 and 277).",
    "Domestic workers and small traditional crafts have laws of their own (art. 4).",
    "A blog reports a bill to raise Annual leave to 21 days from 1 January 2027, still to be voted on in July 2026. No vote or published law was found, so 18 are here. Check the Official Bulletin.",
  ],
  forEachWorker: [
    "Is under 18: they earn 2 days a month, so add 6 days of Annual leave with a Yearly addition. Its last Leave year is the one in which they turn 18.",
    "Leaves in their first 6 months, after at least a month’s work: the law owes them 1.5 days for each full month, or 2 if they’re under 18 (art. 252). Time gives none before the 6 months are over, so add them with an Adjustment.",
    "Leaves partway through a month: the law counts that month as a whole one after 6 months’ service (art. 251). Add what’s missing with an Adjustment.",
    "Is ill from the pregnancy or the birth, by a doctor’s certificate: her leave may start up to 8 weeks before the due date and last up to 14 weeks after the birth (art. 154). Add the weeks to her Maternity leave with an Adjustment that also makes its Window close later.",
    "Has her baby after the due date: she still has 7 weeks from the birth. Add any days she’s short of to her Maternity leave with an Adjustment.",
  ],
};
