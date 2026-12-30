import type { CountryTemplate } from "../template.ts";

const checked = "2026-12-30";

/** Togo’s statutory minimum, by the Labour Code of 2021. */
export const togo: CountryTemplate = {
  country: "TG",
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
          allowance: 30,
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
          allowanceForSeveral: 17,
          window: {
            opensWeeksBefore: 11,
            closes: { count: 17, unit: "weeks" },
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
      "Two and a half days a month (art. 200). The Code doesn’t say what kind of days. The national agreement of 2026 reads the law as 30 calendar days a year (art. 49), so every day of a week off counts here. The right to it comes after a year’s service (art. 201). Someone who leaves earlier is paid for their share. The Code adds nothing for long service.",
    sickness:
      "Recorded and not counted: the Code sets no days of leave. It lets an employer end the contract after 6 months’ absence in a row, or over 6 months in 12 (art. 65). That limits how long the job is protected.",
    maternity:
      "14 weeks, 6 of them after the birth (art. 190). With two or more babies, 3 weeks more. The Window opens earlier and closes later than the Code’s dates, for an early birth or illness.",
  },
  sources: [
    {
      url: "https://faolex.fao.org/docs/pdf/tog213551.pdf",
      what: "Labour Code, Law 2021-012, in the Official Journal of 18 June 2021, in French: arts. 65, 136 to 146, 190, 191 and 200 to 202",
      kind: "statute",
      checked,
    },
    {
      url: "https://faolex.fao.org/docs/pdf/tog218226.pdf",
      what: "Official Journal of 15 November 2022: Law 2022-019, the new art. 190 on maternity leave",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.lqdd.org/wp-content/uploads/2026/07/Convention-Collective-Interprofessionnelle-Togo-2026.pdf",
      what: "The interprofessional agreement, a scan of the copy stamped by the Lomé labour court, in French: arts. 1 to 3 and 49 to 51",
      kind: "secondary",
      checked,
    },
    {
      url: "https://www.lqdd.org/nouvelle-convention-collective-togo-2026/",
      what: "A Togolese legal site: the agreement was filed on 19 May 2026 and applies from 20 May",
      kind: "secondary",
      checked,
    },
    {
      url: "https://www.lqdd.org/convention-collective-applicable-togo/",
      what: "The same site: it found no order that extends the agreement of 2026 to everyone",
      kind: "secondary",
      checked,
    },
    {
      url: "https://www.republicoftogo.com/toutes-les-rubriques/social/patronat-et-syndicats-signent-une-nouvelle-convention-collective",
      what: "Republic of Togo news site, May 2026: the agreement was signed, in place of the one of 2011",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    "The Code gives no leave of its own for a birth, a marriage or a death. It only keeps up to 10 days a year granted for them from being taken off Annual leave (art. 200).",
    "The interprofessional agreement in force since 20 May 2026 has days for them: 2 for a birth, to take within 6 months, 3 for the Worker’s marriage and 1 for a child’s, brother’s or sister’s, 4 for the death of a spouse or anyone in the direct line, 3 for a parent-in-law and 2 for a brother or sister (art. 50). A Worker who loses a spouse or child may also have up to a month’s paid absence (art. 51).",
    "By the Code an agreement binds those who signed it and their members, and everyone only by a minister’s order (arts. 138 and 143). No such order was found, though the agreement itself says it covers every employer in Togo. If it binds you, turn those Types on in this Policy.",
    "An employer and a Worker may agree to leave in proportion after 6 months. Leave may also be put off by agreement, but not beyond 2 years’ service (art. 201). Nothing read says that it’s lost, so here it never lapses.",
    "An hour a day to breastfeed for 15 months isn’t here. Nor are the agreement’s days for a baptism, moving house or a sick child.",
  ],
  forEachWorker: [
    "Was recruited outside Togo: add the days needed to travel home and back to their Annual leave with a Yearly addition (art. 202).",
    "Is ill from the pregnancy or birth, or has a baby whose health or disability needs it: add 3 weeks to her Maternity leave with an Adjustment. With two or more babies she has them already.",
    "Has her baby after the due date: she keeps the whole 6 weeks after the birth. Add any she’s short of with an Adjustment.",
  ],
};
