import type { CountryTemplate } from "../template.ts";

const checked = "2026-12-30";

/** Rwanda’s statutory minimum, by the Labour Law of 2018 and the Order of 2023. */
export const rwanda: CountryTemplate = {
  country: "RW",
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
              { months: 36, allowance: 19 },
              { months: 72, allowance: 20 },
              { months: 108, allowance: 21 },
            ],
          },
          proRate: false,
          accrual: "monthly",
          waitingPeriod: {
            length: 12,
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
          window: { opensWeeksBefore: 2, closes: { count: 15, unit: "weeks" } },
          mostBlocks: 1,
        },
      },
      paternity: {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "arrival",
          unit: "calendarDays",
          allowance: 7,
          allowanceForSeveral: null,
          window: { opensWeeksBefore: 0, closes: { count: 3, unit: "months" } },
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
                name: "Death of a spouse",
                allowance: 7,
                deadline: null,
                mostBlocks: 1,
              },
              {
                name: "Death of a child or adopted child",
                allowance: 5,
                deadline: null,
                mostBlocks: 1,
              },
              {
                name: "Death of a parent or parent-in-law",
                allowance: 4,
                deadline: null,
                mostBlocks: 1,
              },
              {
                name: "Death of a brother or sister",
                allowance: 4,
                deadline: null,
                mostBlocks: 1,
              },
              {
                name: "Death of a grandparent",
                allowance: 3,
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
          gives: { allowance: 2, deadline: null, mostBlocks: 1 },
        },
      },
    },
  },
  about: {
    annual:
      "A day and a half for each month of work, to take after a year, and one more day a year for every 3 years’ service, up to 21 (art. 46). The right to ask for it lasts 2 years (art. 50). The law names no smaller amount for part-timers, so nobody’s is pro-rated.",
    sickness:
      "Recorded and not counted: the law’s limits are for each illness, not a year. A doctor’s certificate gives up to 15 days, and three doctors may then give up to 6 months (arts. 54 and 55).",
    maternity:
      "14 weeks in a row, up to 2 of them before the birth (art. 54 of the Order of 2023).",
    paternity:
      "7 calendar days when his wife gives birth. The Order doesn’t say by when, so the Window here is a wide one (art. 58).",
    bereavement:
      "Circumstantial leave, taken when the death happens and not split (arts. 59 and 60).",
    marriage:
      "For their own civil marriage, taken when it happens and not split (arts. 59 and 60).",
  },
  sources: [
    {
      url: "https://www.minijust.gov.rw/fileadmin/user_upload/Minijust/Publications/Laws/Labour_law_2018.pdf",
      what: "Law 66/2018, the Official Gazette, in English: arts. 2 and 45 to 62",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.minijust.gov.rw/fileadmin/user_upload/Minijust/Publications/Laws/Labour_law_2023.pdf",
      what: "Law 027/2023, amending it: maternity and paternity leave are set by a minister’s Order",
      kind: "statute",
      checked,
    },
    {
      url: "https://imvahonshya.co.rw/wp-content/uploads/2023/08/HR-SAFETY-REGULATIONS1.pdf",
      what: "Ministerial Order 02/MIFOTRA/23, the Official Gazette of 2 August 2023, on a newspaper’s site: arts. 54 to 61 and 63",
      kind: "statute",
      checked,
    },
    {
      url: "https://wageindicator.org/en-rw/work-in-rwanda/labour-law/maternity-and-work",
      what: "WageIndicator: 14 weeks, still by the Order of 2023",
      kind: "secondary",
      checked,
    },
    {
      url: "https://wageindicator.org/en-rw/work-in-rwanda/labour-law/annual-leave-and-holidays",
      what: "WageIndicator: 18 to 21 days, and a share for fewer than 45 hours a week",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    "WageIndicator says that someone working fewer than 45 hours a week has a share of Annual leave. The law read doesn’t say so. Someone who wants that turns on pro-rating.",
    "3 working days for a transfer of more than 30 kilometres from the usual place of work aren’t here: give them a Type of its own (art. 59).",
    "Time off to breastfeed, an hour a day for a year after she returns, isn’t in this Policy (art. 59 of the Law).",
    "A review of the maternity benefits law was reported for the end of 2026. No change to these amounts was found, but the report itself couldn’t be opened.",
  ],
  forEachWorker: [
    "Leaves in their first year: the law pays the Annual leave they’ve earned (art. 49), but Time shows none before the year is up. Add 1½ days for each month worked with an Adjustment.",
    "Is 16 or 17: they earn 2 days a month, so add 6 days of Annual leave with a Yearly addition. Its last Leave year is the one in which they turn 18.",
    "Has complications from the birth, or a baby who does, by a doctor’s certificate: add 5 weeks to her Maternity leave, for the law’s month, with an Adjustment that also makes its Window close later. For the father, add 7 days to his Paternity leave, for the law’s 5 working days.",
    "Has a premature baby: she’s due the time left to the expected date, and then the 14 weeks. Add those weeks to her Maternity leave with an Adjustment that also makes its Window close later.",
    "Has a stillborn baby from the 20th week of pregnancy: she has 8 weeks from that day, of the 14 Time shows. If a baby dies after the birth, she keeps the rest of the 14. A miscarriage before 20 weeks is Sickness.",
    "Loses his wife, who leaves a baby under 3 months old: the law gives a month more. Add 23 days to his Bereavement leave with an Adjustment, or 27 on a six-day week.",
  ],
};
