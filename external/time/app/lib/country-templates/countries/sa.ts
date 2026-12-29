import type { CountryTemplate } from "../template.ts";

/** The day each source here was opened. */
const checked = "2026-12-28";

/** Saudi Arabia’s statutory minimum. The template that most needs legal review, as the law names no Unit. */
export const saudiArabia: CountryTemplate = {
  country: "SA",
  version: 1,
  lawAsOf: "2027-01-01",
  grade: "fits",
  setup: {
    leaveYear: {
      from: "startDate",
      months: 0,
    },
    holidays: {
      kind: "fixed",
    },
    timesheet: null,
    entries: {
      annual: {
        approval: true,
        backdating: "none",
        counting: {
          per: "leaveYear",
          unit: "days",
          allowance: 21,
          steps: {
            countFrom: "reachedIn",
            list: [
              {
                months: 60,
                allowance: 30,
              },
            ],
          },
          proRate: false,
          accrual: "monthly",
          waitingPeriod: "none",
          carryOver: {
            tiers: [
              {
                cap: "unlimited",
                expiryMonths: 12,
              },
            ],
            deficitCarries: false,
            protectedBy: [],
          },
        },
      },
      sickness: {
        approval: false,
        backdating: "unlimited",
        counting: {
          per: "rolling",
          unit: "days",
          allowance: 120,
          length: {
            count: 12,
            unit: "months",
          },
          runs: "forward",
          proRate: false,
        },
      },
      maternity: {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "arrival",
          unit: "weeks",
          allowance: 12,
          allowanceForSeveral: null,
          window: {
            opensWeeksBefore: 4,
            closes: {
              count: 12,
              unit: "weeks",
            },
          },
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
          window: {
            opensWeeksBefore: 0,
            closes: {
              count: 2,
              unit: "weeks",
            },
          },
          mostBlocks: 1,
        },
      },
      bereavement: {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "occasion",
          unit: "calendarDays",
          dayCount: {
            days: "exceptHolidays",
          },
          proRate: false,
          gives: {
            cases: [
              {
                name: "Death of a wife, parent, grandparent, child or grandchild",
                allowance: 7,
                deadline: null,
                mostBlocks: 1,
              },
              {
                name: "Death of a brother or sister",
                allowance: 5,
                deadline: null,
                mostBlocks: 1,
              },
              {
                name: "Death of a husband, for a Muslim widow",
                allowance: 133,
                deadline: null,
                mostBlocks: 1,
              },
              {
                name: "Death of a husband, for another widow",
                allowance: 15,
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
          unit: "days",
          proRate: false,
          gives: {
            allowance: 5,
            deadline: null,
            mostBlocks: 1,
          },
        },
      },
    },
  },
  about: {
    annual:
      "21 days, and 30 after 5 years with the same employer. The law names no Unit. They’re Working days here, not pro-rated for someone who works fewer days a week.",
    sickness:
      "30 days on full pay, 60 on three quarters and 30 unpaid, in the 12 months from the first of them. Recorded in Working days, not pro-rated, as the law names no Unit.",
    maternity:
      "Up to 4 weeks before the due date, and 6 that must follow the birth.",
    paternity:
      "Within 7 days of the birth. The Window here is a week longer, so that none is refused.",
    bereavement:
      "The law gives 5 days, and 3 for a brother or sister. They’re 7 and 5 calendar days here, except Holidays, as it names no Unit: enough for as many Working days. A Muslim widow has 4 months and 10 days.",
  },
  sources: [
    {
      url: "https://www.hrsd.gov.sa/sites/default/files/2023-02/Labor.pdf",
      what: "Labor Law in English, before the changes of 2025: arts. 109 to 117, 151 and 160",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.clydeco.com/en/insights/2025/04/ksa-labour-law-amendments-leave-entitlement",
      what: "The changes of 2025, and whether the days are calendar or working days",
      kind: "secondary",
      checked,
    },
    {
      url: "https://www.deloitte.com/middle-east/en/services/tax/perspectives/significant-amendments-saudi-arabias-labour-law-implementing-regulations.html",
      what: "The changes of 2025: 12 weeks’ maternity leave, and 3 days for a brother or sister",
      kind: "secondary",
      checked,
    },
    {
      url: "https://www.okaz.com.sa/local/na/2240202",
      what: "In Arabic: holidays and rest days inside annual leave",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    "This most needs legal review: the law says 21 and 30 days and names no Unit. A law firm reads calendar days in the law, and working days in the ministry’s practice and its contract template of 2025. An employer who reads calendar days sets 21 and 30, except Holidays.",
    "The law’s text since the changes of 2025 wasn’t opened, nor art. 24 of its Regulations, which is reported to add Holidays to annual leave. Both rest on others’ accounts.",
    "The law doesn’t say how often marriage leave is given. Time gives it for each marriage.",
    "Rules of the special economic zones weren’t checked.",
  ],
  forEachWorker: [
    "Asks for the extra unpaid month after maternity leave: add 5 weeks to it with an Adjustment that also makes its Window close later.",
    "Has a sick or disabled baby who needs constant care: add 5 weeks to their Maternity leave with an Adjustment that also makes its Window close later, and 5 more if they ask for the unpaid month.",
    "Has Annual leave put off by their employer past the year: see that they take it within 90 days, or with their consent in writing.",
    "Is widowed while pregnant: she may stay on leave, unpaid, until the birth. Add the days to her Bereavement leave with an Adjustment.",
    "Goes on Hajj: the law gives 10 to 15 days after 2 years, once. Record it under a Type of its own.",
  ],
};
