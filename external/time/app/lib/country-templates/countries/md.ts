import type { CountryTemplate } from "../template.ts";

const checked = "2026-12-28";

export const moldova: CountryTemplate = {
  country: "MD",
  version: 2,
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
          dayCount: { days: "exceptHolidays" },
          allowance: 28,
          wholeFirstYear: false,
          accrual: "upfront",
          waitingPeriod: {
            length: 6,
            unit: "months",
            variant: "creditedAtEnd",
          },
          carryOver: {
            tiers: [{ cap: "unlimited", expiryMonths: null }],
            deficitCarries: false,
            protectedBy: [],
          },
          schedulingRules: [
            {
              kind: "requirement",
              id: "two-weeks",
              length: { amount: 2, unit: "weeks" },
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
          allowance: 126,
          allowanceForSeveral: 140,
          window: {
            opensWeeksBefore: 16,
            closes: { count: 20, unit: "weeks" },
          },
          mostBlocks: null,
        },
      },
      paternity: {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "arrival",
          unit: "calendarDays",
          allowance: 15,
          allowanceForSeveral: 30,
          window: {
            opensWeeksBefore: 0,
            closes: { count: 12, unit: "months" },
          },
          mostBlocks: 3,
        },
      },
      bereavement: "none",
      marriage: "none",
    },
  },
  about: {
    annual:
      "Holidays aren’t counted. A new Worker has the year’s leave after 6 months’ work. No rule by which unused days lapse was found, so they’re kept for good.",
    sickness:
      "Recorded and not counted. No limit on the days off was confirmed.",
    maternity:
      "70 days before the birth and 56 after, 70 after for more than one child.",
    paternity: "15 days for each child, in up to 3 parts of at least 5.",
  },
  sources: [
    {
      url: "https://gov.md/sites/default/files/media/documents/sedinte-de-guvern/2026-06/635-MMPS-2026.pdf",
      what: "The Government’s bill of June 2026 on leave in Working days, quoting the Labour Code in force: arts 113, 115, 118 and 121",
      kind: "official",
      checked,
    },
    {
      url: "https://particip.gov.md/ro/download_attachment/46198",
      what: "The Ministry’s note on the draft, quoting art 113",
      kind: "official",
      checked,
    },
    {
      url: "https://particip.gov.md/ro/download_attachment/40332",
      what: "Paternity leave: the text of art 124-1",
      kind: "official",
      checked,
    },
    {
      url: "https://wageindicator.org/ro-md/munca-in-moldova/legislatia-muncii/concediu-anual/",
      what: "Annual leave: the 6 months, Holidays and extra days",
      kind: "secondary",
      checked,
    },
    {
      url: "https://wageindicator.org/ro-md/munca-in-moldova/legislatia-muncii/responsabilitatile-familiei/",
      what: "Paternity leave",
      kind: "secondary",
      checked,
    },
    {
      url: "https://wageindicator.org/ro-md/munca-in-moldova/legislatia-muncii/maternitatea-si-munca/",
      what: "Maternity leave",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    "The Labour Code itself couldn’t be opened: only the articles the Government quotes were read, and maternity leave is from a secondary source.",
    "No statutory leave for a wedding or a death was found. That isn’t proof there is none.",
    "A bill would count annual leave in Working days. It isn’t in force on 1 January 2027.",
  ],
  forEachWorker: [
    "Is under 18, severely sight-impaired or works in harmful conditions: add 4 days of Annual leave with a Yearly addition. For someone under 18, its last Leave year is the one in which they turn 18.",
    "Has two or more children under 14, or a disabled child: add 4 days of Annual leave with a Yearly addition, for one of the parents. With two or more, its last Leave year is the one in which they stop having two under 14.",
    "Is expecting three or more children: add 42 days to their Maternity leave with an Adjustment.",
    "Has complications at the birth of one child: add 14 days to their Maternity leave with an Adjustment.",
    "Is the father of three or more children born together: add 15 days to his Paternity leave for each after the second with an Adjustment.",
  ],
};
