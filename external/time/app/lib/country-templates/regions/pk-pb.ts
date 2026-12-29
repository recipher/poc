import { annualLeave, weeksForABirth } from "../pakistani-settings.ts";
import type { RegionTemplate } from "../template.ts";

/** The day each source here was opened. */
const checked = "2026-12-29";

/** What Punjab’s Labour Code adds to Pakistan’s, though it may not be in force. */
export const punjab: RegionTemplate = {
  country: "PK",
  region: "PK-PB",
  version: 1,
  lawAsOf: "2027-01-01",
  grade: "fits",
  setup: {
    leaveYear: null,
    holidays: null,
    timesheet: null,
    entries: {
      annual: annualLeave(18, 14),
      sickness: "none",
      maternity: weeksForABirth(14),
      paternity: {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "arrival",
          unit: "calendarDays",
          allowance: 7,
          allowanceForSeveral: null,
          window: { opensWeeksBefore: 1, closes: { count: 4, unit: "weeks" } },
          mostBlocks: null,
        },
      },
      bereavement: "none",
      marriage: "none",
    },
  },
  about: {
    annual:
      "18 calendar days by the Labour Code, after 12 months’ service. Weekly days off count and Holidays don’t. The Code lets 30 build up in all. The law before it gives 14.",
    maternity:
      "14 weeks by the Code, after six months’ service: 6 before the birth and 8 after. The law before it gives 12, after four months.",
    paternity:
      "7 calendar days by the Code, from the birth or just before it, for a father with fewer than two children. The law before it gives them in factories alone.",
  },
  sources: [
    {
      url: "https://labour.punjab.gov.pk/system/files/Punjab%20Labour%20Code%202026_compressed_0.pdf",
      what: "Punjab Labour Code 2026, Act IX of 2026, ss.1, 192 to 198: the Labour Department’s scan of the gazette",
      kind: "statute",
      checked,
    },
    {
      url: "https://clr.org.pk/punjab-labour-code-2026/en/",
      what: "The same, with ss.434 and 435: the Centre for Labour Research’s copy",
      kind: "statute",
      checked,
    },
    {
      url: "https://labour.punjab.gov.pk/system/files/Punjab%20Restriction%20on%20Employment%20of%20Children%20Rules%202026.pdf",
      what: "Rules the Labour Department made in June 2026 under an Act the Code repeals",
      kind: "statute",
      checked,
    },
    {
      url: "https://clr.org.pk/Labour-Laws/Punjab/Punjab%20Factories%20Act%201934.pdf",
      what: "Factories Act 1934 as in Punjab, ss.49-A to 49-J: the law before the Code",
      kind: "statute",
      checked,
    },
    {
      url: "https://clr.org.pk/Labour-Laws/Punjab/Punjab%20Maternity%20Benefit%20Ordinance,%201958.pdf",
      what: "Punjab’s Maternity Benefit Ordinance 1958: the law before the Code",
      kind: "statute",
      checked,
    },
    {
      url: "https://dunyanews.tv/en/Pakistan/954213-punjab-notifies-labour-code-2026-extends-legal-protection-to-all-work",
      what: "A broadcaster, May 2026: the Code is enforced",
      kind: "secondary",
      checked,
    },
    {
      url: "https://www.mianlawchambers.com/practice-areas/labour-employment-law/individual-labour-grievance-notice-drafting-service-pakistan/",
      what: "A law firm, December 2026: no notice that starts the Code was found",
      kind: "secondary",
      checked,
    },
    {
      url: "https://absco.pk/insights/the-punjab-labour-code-2026-a-transformative-shift-in-employment-law-and-workplace-regulation/",
      what: "A law firm, April 2026: the Code awaits a notice, and the old law holds until then",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    "Whether the Labour Code is in force isn’t confirmed. It was made and gazetted on 10 February 2026, but starts only on a date a further notice gives, and no such notice was found. Newspapers said in May 2026 that it was enforced, yet in June the Labour Department still made rules under an Act the Code repeals. A law firm had found no notice by 23 December 2026. The gazette’s own sites couldn’t be opened.",
    "The Code’s figures are here either way, as none is less than the law before it gives. If it isn’t in force, employers owe only what Pakistan’s own template gives, and 7 days of Paternity leave in factories.",
    "The Code’s year for Annual leave is the calendar year. Here it’s the Leave year of the Policy for Pakistan.",
    "A year’s Annual leave is earned in the year before it. Time still cuts it to a share for someone who leaves part-way through the year they take it in.",
    "The Code lets an inspector reduce Maternity and Paternity leave for employers of fewer than 20.",
    "The Code’s leave for widows, up to 130 days, isn’t one of the six Types a template sets, so it isn’t here.",
    "The rest of Pakistan’s own template still holds here, with what it asks for each Worker.",
  ],
  forEachWorker: [
    "Leaves part-way through a Leave year, after their first 12 months: give them the whole of that year’s Annual leave, not a share, with an Adjustment.",
    "Is widowed, and isn’t registered with social security: the Code gives paid leave for the time her faith asks, up to 130 days. Add a Type for it to this Policy, counted per Occasion.",
  ],
};
