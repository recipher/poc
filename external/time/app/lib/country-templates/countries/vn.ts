import type { CountryTemplate } from "../template.ts";

/** The day each source here was opened. */
const checked = "2026-12-28";

/**
 * One more day for every five years with the employer, with no most (art.
 * 114), here to fifty years.
 */
const lengthOfService = Array.from({ length: 10 }, (_, index) => ({
  months: (index + 1) * 60,
  allowance: 13 + index,
}));

/** Vietnam’s statutory minimum. */
export const vietnam: CountryTemplate = {
  country: "VN",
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
          unit: "days",
          allowance: 12,
          steps: { countFrom: "reachedIn", list: lengthOfService },
          proRate: false,
          accrual: "monthly",
          waitingPeriod: "none",
          carryOver: {
            tiers: [{ cap: null, expiryMonths: null }],
            deficitCarries: false,
            protectedBy: [],
          },
        },
      },
      sickness: {
        approval: false,
        backdating: "unlimited",
        counting: {
          per: "leaveYear",
          unit: "days",
          allowance: 30,
          steps: {
            countFrom: "reachedIn",
            list: [
              { months: 180, allowance: 40 },
              { months: 360, allowance: 60 },
            ],
          },
          proRate: false,
          wholeFirstYear: true,
          accrual: "upfront",
          waitingPeriod: "none",
          carryOver: {
            tiers: [{ cap: null, expiryMonths: null }],
            deficitCarries: false,
            protectedBy: [],
          },
        },
      },
      maternity: {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "arrival",
          unit: "calendarDays",
          allowance: 184,
          allowanceForSeveral: 215,
          window: { opensWeeksBefore: 9, closes: { count: 31, unit: "weeks" } },
          mostBlocks: null,
        },
      },
      paternity: {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "arrival",
          unit: "days",
          allowance: 5,
          allowanceForSeveral: 10,
          window: { opensWeeksBefore: 0, closes: { count: 9, unit: "weeks" } },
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
                name: "Death of a parent, spouse, spouse’s parent or child",
                allowance: 3,
                deadline: null,
                mostBlocks: null,
              },
              {
                name: "Death of a grandparent, brother or sister, unpaid",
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
                allowance: 1,
                deadline: null,
                mostBlocks: null,
              },
              {
                name: "Marriage of a parent, brother or sister, unpaid",
                allowance: 1,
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
      "12 days, and one more for every 5 years with the employer (arts.113 and 114). Nothing read cuts this for part-timers, so nobody’s is pro-rated.",
    sickness:
      "30 working days a calendar year, 40 from 15 years of social insurance and 60 from 30.",
    maternity:
      "6 months, at most 2 before the birth, and a month more for each extra child: as the most days those months can be.",
    paternity: "5 working days, or 10 for twins, within 60 days of the birth.",
    bereavement:
      "The Code says only “days”: they’re Working days here, which never give less. (Art.115.)",
    marriage:
      "The Code says only “days”: they’re Working days here, which never give less. (Art.115.)",
  },
  sources: [
    {
      url: "https://docs.google.com/document/d/1US67Y47gdTgCHupbOAscBwLQyR5NxAz-/export?format=pdf",
      what: "Labour Code 2019, an unofficial copy in English: arts.113 to 115 and 139",
      kind: "statute",
      checked,
    },
    {
      url: "https://english.luatvietnam.vn/lao-dong/law-41-2024-qh15-on-social-insurance-360809-d1.html",
      what: "Social Insurance Law 41/2024/QH15, in English: arts.43 and 53",
      kind: "statute",
      checked,
    },
    {
      url: "https://global.lockton.com/us/en/news-insights/vietnam-extends-maternity-and-paternity-leave-for-employees-welcoming-a-second-child",
      what: "A second child, from 1 July 2026: 7 months for the mother and 10 working days for the father",
      kind: "secondary",
      checked,
    },
    {
      url: "https://www.rajahtannasia.com/wp-content/uploads/2026/12/Regional-Employment-Law-Review-2026.pdf",
      what: "Rajah & Tann, review of 2026: the same, by Decree 168/2026",
      kind: "secondary",
      checked,
    },
    {
      url: "https://www.tilleke.com/wp-content/uploads/2026/12/Tilleke-DNA-Legal-Comparative-Guide-Employment-2026.pdf",
      what: "Drew Network Asia and Tilleke & Gibbins, comparative employment guide, December 2026: Vietnam",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    "Annual leave may be saved over up to 3 years only by agreement, so here none carries over.",
    "Sick leave grows with years of social insurance, and annual leave with service here. A Worker has one Service date for both.",
    "Longer sick leave for listed diseases, and days for a child’s illness, aren’t here.",
    "Annual leave stops growing here after 50 years’ service. The law has no most.",
    "The law gives the year’s Sickness whole. Time cuts it to a share for someone who leaves part-way through a Leave year.",
  ],
  forEachWorker: [
    "Is under 18 or has a disability, or does hazardous work: add 2 days of Annual leave each Leave year with an Adjustment, or 4 for very hazardous work. Hazardous work also brings 10 more days of Sickness.",
    "Has paid social insurance for 15 years or more, but joined later: add 10 days of Sickness each Leave year with an Adjustment, or 30 from 30 years.",
    "Has her second child: add 31 calendar days to her Maternity leave with an Adjustment.",
    "Has triplets or more: add 31 calendar days to her Maternity leave for each child after the second, with an Adjustment that also makes its Window close later. For the father, add 3 days of Paternity leave for each.",
    "Is the father of a second child: add 5 days to his Paternity leave with an Adjustment.",
    "Is the father of a baby born by caesarean, or before 32 weeks: add 2 days to his Paternity leave with an Adjustment, or 4 for twins by caesarean.",
    "Agrees to save annual leave up: add those days to the next Leave year with an Adjustment.",
    "Leaves part-way through a Leave year: give them the whole of that year’s Sickness, not a share, with an Adjustment.",
  ],
};
