import type { CountryTemplate } from "../template.ts";
import {
  cutForLeavers,
  hoursEachYear,
  leaving,
  otherLeaveNotChecked,
} from "../us-state-leave.ts";

/** The day each source here was opened. */
const checked = "2026-12-28";

const labor = "https://labor.illinois.gov";

/** What Illinois' law adds to the USA's. */
export const illinois: CountryTemplate = {
  country: "US",
  region: "US-IL",
  version: 1,
  lawAsOf: "2027-01-01",
  grade: "workaround",
  setup: {
    leaveYear: null,
    holidays: null,
    timesheet: null,
    entries: {
      annual: hoursEachYear(40, { wait: 90, approval: true }),
      sickness: "none",
      maternity: "none",
      paternity: "none",
      bereavement: {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "occasion",
          unit: "days",
          proRate: false,
          gives: {
            cases: [
              // 60 days to finish it, rounded up to whole weeks.
              {
                name: "Family death, pregnancy loss, or failed adoption or surrogacy",
                allowance: 10,
                deadline: { by: "finish", count: 9, unit: "weeks" },
                mostBlocks: null,
              },
              // 12 weeks.
              {
                name: "Death of a child by suicide or homicide",
                allowance: 60,
                deadline: { by: "finish", count: 1, unit: "years" },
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
      "Paid leave for any reason, illness too: an hour for every 40 worked, up to 40 a year, to use once employed 90 days. Someone ill may use it, so there’s no separate paid sick leave.",
    bereavement:
      "Unpaid. Ten workdays for the death of a child, partner, parent, parent-in-law, brother, sister, grandparent, grandchild or step-parent. It’s also for a miscarriage, a stillbirth, fertility treatment, an adoption or a surrogacy that fails, or a diagnosis that affects pregnancy or fertility. For a child lost to suicide or homicide it’s 12 weeks.",
  },
  sources: [
    {
      url: `${labor}/faqs/paidleavefaq.html`,
      what: "Department of Labor on the Paid Leave for All Workers Act: 40 hours a year for any reason, 90 days, giving it at once, and Chicago and Cook County",
      kind: "official",
      checked,
    },
    {
      url: `${labor}/laws-rules/leave_rights_division/family-bereavement-leave-act.html`,
      what: "Department of Labor on the Family Bereavement Leave Act: 10 workdays, within 60 days, 6 weeks a year at most",
      kind: "official",
      checked,
    },
    {
      url: `${labor}/laws-rules/leave_rights_division/child-extended-bereavement-and-leave-act.html`,
      what: "Department of Labor on the Child Extended Bereavement Leave Act: 12 weeks, or 6 from employers of 50 to 249",
      kind: "official",
      checked: "2026-12-29",
    },
    {
      url: `${labor}/faqs/child-extended-bereavement-leave-act-faq.html`,
      what: "Department of Labor’s answers on the same act: a year to finish it",
      kind: "official",
      checked: "2026-12-29",
    },
    {
      url: `${labor}/laws-rules/leave_rights_division/family-neonatal-intensive-care-leave-act0.html`,
      what: "Department of Labor on the Family Neonatal Intensive Care Leave Act: 20 days, or 10 from employers of 16 to 50",
      kind: "official",
      checked: "2026-12-29",
    },
    {
      url: "https://www.law.cornell.edu/regulations/illinois/Ill-Admin-Code-tit-56-SS-5210.110",
      what: "56 Ill. Admin. Code 5210.110: pregnancy leave on the terms of other disability leave",
      kind: "statute",
      checked,
    },
  ],
  cannotHold: [
    "Chicago and Cook County have paid leave laws of their own, which apply there instead. An Account Policy for Illinois is the place for them.",
    "The law has a Worker earn an hour for every 40 worked, which Time can’t count. Here everyone has the year’s hours at its start, part-timers too, which is never less.",
    "The 60 days to finish bereavement leave run from hearing of the event, and the year for a child lost to suicide or homicide from telling the employer. Time counts from the event’s date, and in weeks, so 60 days are 63.",
    "At most 6 weeks of bereavement leave in 12 months for several events. Time doesn’t limit it.",
    "Bereavement leave is from employers of 50 or more, for a child lost to suicide or homicide 12 weeks from 250 and 6 under that. If yours is smaller, change the 60 days to 30. Here everyone has it from the first day.",
    "The statutes themselves weren’t read. The figures are the Department of Labor’s.",
    cutForLeavers("Annual leave"),
    otherLeaveNotChecked,
  ],
  forEachWorker: [
    "Has a child in neonatal intensive care: add as many days as the child is there, up to 20, to their Maternity or Paternity leave with an Adjustment. Employers of 16 to 50 may give 10.",
    "Hears of a death late, or tells you later of a child lost to suicide or homicide: agree to days after the date Time shows.",
    leaving(40, "Annual leave"),
  ],
};
