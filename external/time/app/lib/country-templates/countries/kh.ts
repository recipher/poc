import type { CountryTemplate } from "../template.ts";

/** The day each source here was opened. */
const checked = "2026-12-28";

/**
 * One more day for every three years’ service, with no most (art. 166), here
 * to fifty years.
 */
const lengthOfService = Array.from({ length: 16 }, (_, index) => ({
  months: (index + 1) * 36,
  allowance: 19 + index,
}));

/** Cambodia’s statutory minimum, by the Labour Law of 1997. */
export const cambodia: CountryTemplate = {
  country: "KH",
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
          steps: { countFrom: "reachedIn", list: lengthOfService },
          proRate: true,
          accrual: "monthly",
          waitingPeriod: {
            length: 12,
            unit: "months",
            variant: "creditedAtEnd",
          },
          carryOver: {
            tiers: [{ cap: "unlimited", expiryMonths: 36 }],
            deficitCarries: false,
            protectedBy: [],
          },
          schedulingRules: [
            {
              kind: "total",
              id: "twelve-days",
              length: { amount: 12, unit: "days" },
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
          allowance: 90,
          allowanceForSeveral: null,
          window: {
            opensWeeksBefore: 13,
            closes: { count: 13, unit: "weeks" },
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
          allowance: 7,
          allowanceForSeveral: null,
          window: { opensWeeksBefore: 4, closes: { count: 13, unit: "weeks" } },
          mostBlocks: null,
        },
      },
      bereavement: {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "leaveYear",
          unit: "days",
          allowance: 7,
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
      marriage: {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "leaveYear",
          unit: "days",
          allowance: 7,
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
    },
  },
  about: {
    annual:
      "A day and a half a month, to take after a year, and one more day a year for every 3 years’ service.",
    sickness:
      "Recorded and not counted: the law sets no days. A certificate protects the job for up to 6 months.",
    paternity:
      "From the 7 days a year of special leave, which also cover marriage and bereavement. No dates for it were found in the law, so its Window here is a wide one.",
    bereavement:
      "For the death or illness of a spouse, parent or child, by special leave.",
    marriage: "For their own marriage or a child’s, by special leave.",
  },
  sources: [
    {
      url: "https://www.wto.org/english/thewto_e/acc_e/khm_e/wtacckhm3a3_leg_49.pdf",
      what: "Labour Law 1997, in English: arts.166 to 171, 182 and 183",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.tilleke.com/wp-content/uploads/2026/12/Tilleke-DNA-Legal-Comparative-Guide-Employment-2026.pdf",
      what: "Drew Network Asia and Tilleke & Gibbins, comparative employment guide, December 2026: special leave by Prakas 263/26 of 30 October 2026",
      kind: "secondary",
      checked,
    },
    {
      url: "https://www.betterwork.org/wp-content/uploads/Cambodian-Labour-Law-Guide_FINAL-2020_16-07-2020.pdf",
      what: "ILO Better Work: the extra day every 3 years, and sick leave to 6 months",
      kind: "official",
      checked,
    },
    {
      url: "https://wageindicator.org/en-kh/work-in-cambodia/labour-law/annual-leave-and-holidays",
      what: "18 working days on 48 hours a week, and less in proportion below",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    "Special leave is 7 days a year in all, for marriage, a birth, illness and death. Time can’t share one amount between Types, so each has 7.",
    "Special leave may be taken off annual leave, or made up in hours. Time does neither by itself.",
    "Only annual leave over 12 days a year may be put off, for 3 years. Here all of it carries over, with a Requirement to take 12 days each Leave year.",
    "The extra days stop growing here after 50 years’ service. The law has no most.",
    "The changes of 2021 to the Labour Law weren’t read against the text of 1997.",
    "The law gives the year’s Bereavement leave and Marriage leave whole. Time cuts them to a share for someone who leaves part-way through a Leave year.",
  ],
  forEachWorker: [
    "Takes special leave that you take off their annual leave: subtract those days with an Adjustment.",
    "Marries, is bereaved and has a child in one year: agree the 7 days in all, if that’s what you give, as Time shows 7 for each.",
    "Leaves part-way through a Leave year: give them the whole of that year’s Bereavement leave and Marriage leave, not a share, with an Adjustment.",
  ],
};
