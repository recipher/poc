import type { CountryTemplate } from "../template.ts";

/** The day each source here was opened. */
const checked = "2026-12-28";

/** Indonesia’s statutory minimum, by Law 27 of 2026. */
export const indonesia: CountryTemplate = {
  country: "ID",
  version: 1,
  lawAsOf: "2027-01-01",
  grade: "workaround",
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
          allowance: 12,
          proRate: false,
          wholeFirstYear: false,
          accrual: "upfront",
          waitingPeriod: {
            length: 12,
            unit: "months",
            variant: "nothingUntilEnd",
          },
          carryOver: {
            tiers: [{ cap: "unlimited", expiryMonths: 6 }],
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
          unit: "calendarDays",
          allowance: 92,
          allowanceForSeveral: null,
          window: {
            opensWeeksBefore: 13,
            closes: { count: 14, unit: "weeks" },
          },
          mostBlocks: null,
        },
      },
      paternity: {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "arrival",
          unit: "days",
          allowance: 2,
          allowanceForSeveral: null,
          window: { opensWeeksBefore: 1, closes: { count: 4, unit: "weeks" } },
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
                name: "Death of a spouse, parent, parent-in-law, child or child’s spouse",
                allowance: 2,
                deadline: null,
                mostBlocks: null,
              },
              {
                name: "Death of another member of the household",
                allowance: 1,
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
                allowance: 3,
                deadline: null,
                mostBlocks: null,
              },
              {
                name: "Marriage of their child",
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
      "12 working days after 12 months, which lapse 6 months after the year they’re for. Nothing read cuts this for part-timers, so nobody’s is pro-rated.",
    sickness:
      "Recorded and not counted: it lasts as long as the certificate does, on less pay after 4 months.",
    maternity: "At least 3 months, as the most days three months can be.",
    paternity:
      "For a birth or a miscarriage. No dates for it were found in the law, so its Window here is a wide one.",
    bereavement:
      "From the Manpower Law of 2003. The law says only “days”: they’re Working days here, which never give less.",
    marriage:
      "From the Manpower Law of 2003. The law says only “days”: they’re Working days here, which never give less.",
  },
  sources: [
    {
      url: "https://www.rajahtannasia.com/viewpoints/indonesias-new-manpower-protection-law-law-no-27-of-2026-part-3-wages-leave-and-employee-protection/",
      what: "Rajah & Tann: leave under Law 27 of 2026, in force from 28 October 2026",
      kind: "secondary",
      checked,
    },
    {
      url: "https://www.tilleke.com/wp-content/uploads/2026/12/Tilleke-DNA-Legal-Comparative-Guide-Employment-2026.pdf",
      what: "Drew Network Asia and Tilleke & Gibbins, comparative employment guide, December 2026: Indonesia",
      kind: "secondary",
      checked,
    },
    {
      url: "https://chambers.com/articles/indonesia-enacts-new-employment-protection-law-key-changes-for-employers",
      what: "12 working days after 12 months, and 30 calendar days after 5 years",
      kind: "secondary",
      checked,
    },
    {
      url: "https://id.wikisource.org/wiki/Undang-Undang_Republik_Indonesia_Nomor_13_Tahun_2003",
      what: "Manpower Law 13 of 2003, now repealed: art.93, for marriage and bereavement",
      kind: "statute",
      checked,
    },
  ],
  cannotHold: [
    "Every 5 years’ service brings 30 calendar days of long-service leave, in place of that year’s annual leave. It isn’t here: give it a Type of its own, counted per Occasion.",
    "The text of Law 27 of 2026 couldn’t be opened. Rajah & Tann say the rules on pay during absence are largely unchanged, so marriage and bereavement keep the days of 2003 here. Check them when its regulations come, due by October 2027.",
    "Days for a child’s circumcision or baptism, menstrual leave and religious duty aren’t here.",
    "A year’s Annual leave is earned in the year before it. Time still cuts it to a share for someone who leaves part-way through the year they take it in.",
  ],
  forEachWorker: [
    "Reaches 5 years’ service, or 10, or 15: give 30 calendar days of long-service leave. In the Leave year they take it, subtract the 12 days of Annual leave with an Adjustment.",
    "Needs longer after the birth on medical grounds: add up to 3 months to their Maternity leave with an Adjustment that also makes its Window close later.",
    "Loses the pregnancy: put in that day as the Arrival’s date, so that the Window runs from it. She has a month and a half, or as long as a doctor says.",
    "Agrees more leave when his child is born: add up to 3 days to his Paternity leave with an Adjustment.",
    "Leaves part-way through a Leave year, after their first 12 months: give them the whole of that year’s Annual leave, not a share, with an Adjustment.",
  ],
};
