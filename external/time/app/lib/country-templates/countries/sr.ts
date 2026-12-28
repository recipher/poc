import type { CountryTemplate } from "../template.ts";

/** The day each source here was opened. */
const checked = "2026-12-28";

/** Suriname’s statutory minimum, by the Vakantiewet and the Civil Code. */
export const suriname: CountryTemplate = {
  country: "SR",
  version: 1,
  lawAsOf: "2027-01-01",
  grade: "workaround",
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
            countFrom: "next",
            list: [
              { months: 12, allowance: 14 },
              { months: 24, allowance: 16 },
              { months: 36, allowance: 18 },
            ],
          },
          accrual: "monthly",
          waitingPeriod: "none",
          carryOver: {
            tiers: [{ cap: "unlimited", expiryMonths: null }],
            deficitCarries: true,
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
          unit: "weeks",
          allowance: 16,
          allowanceForSeveral: null,
          window: { opensWeeksBefore: 6, closes: { count: 16, unit: "weeks" } },
          mostBlocks: null,
        },
      },
      paternity: {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "arrival",
          unit: "days",
          allowance: 8,
          allowanceForSeveral: null,
          window: { opensWeeksBefore: 0, closes: { count: 4, unit: "months" } },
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
          gives: { allowance: null, deadline: null, mostBlocks: null },
        },
      },
      marriage: {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "occasion",
          unit: "days",
          proRate: false,
          gives: { allowance: null, deadline: null, mostBlocks: null },
        },
      },
    },
  },
  about: {
    annual:
      "12 days for the first whole calendar year and 2 more each year, to 18. Counted Monday to Saturday, without public holidays. One part must be at least 6 days.",
    sickness:
      "Recorded and not counted: the law keeps pay for at least 6 weeks of an illness.",
    maternity:
      "4 to 6 weeks before the due date and 10 to 12 after the birth, 16 in all.",
    paternity:
      "The day of the birth, the 3 working days after it, 2 when the mother’s leave ends, and 2 more in the first 4 months. The father must take them.",
    bereavement:
      "The law gives a short, fair time for a death and a funeral, and no figure: for someone in the household, a parent, child or other direct relative, a brother or sister. The Approver decides.",
    marriage:
      "The law gives a short, fair time for very special personal circumstances, and doesn’t name a marriage. The Approver decides.",
  },
  sources: [
    {
      url: "https://www.dna.sr/media/egnb5dhm/vakantiewet.pdf",
      what: "Vakantiewet 1975: arts. 3, 7 to 9 and 12",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.dna.sr/media/g1kjnrbj/s-b-_2024_no-_164__boek_7.pdf",
      what: "Civil Code, Book 7 (S.B. 2024 no. 164): arts. 629 and 633a to 634",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.dna.sr/media/3bjewn4q/sb_2019___64.pdf",
      what: "Wet Arbeidsbescherming Gezin (S.B. 2019 no. 64): arts. 3 and 4",
      kind: "statute",
      checked,
    },
  ],
  cannotHold: [
    "Annual leave is earned in one calendar year and taken in the next. Here it can be taken as soon as it’s earned, month by month.",
    "The Act doesn’t say whether Saturdays or holidays count. The six-day week and its 6-day part suggest that Saturdays do and holidays don’t, as here.",
    "Leave taken with permission for more than 30 days in a year cuts the next Annual leave. Here it doesn’t.",
    "The rest of a mother’s leave passes to the father or a relative if she dies or is too ill. A mother who adopts has 6 weeks.",
  ],
  forEachWorker: [
    "Has triplets or more: make their Maternity leave 24 weeks after the birth with an Adjustment that also makes its Window close later.",
    "Has their baby after the due date, with fewer than 10 weeks left: make it 10 weeks after the birth with an Adjustment.",
    "Takes the last 2 days of Paternity leave when the mother’s leave ends more than 4 months after the birth: make its Window close later with an Adjustment.",
  ],
};
