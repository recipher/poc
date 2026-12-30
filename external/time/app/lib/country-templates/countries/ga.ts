import type { CountryTemplate } from "../template.ts";

const checked = "2026-12-30";

/**
 * 2 more days from the fifth year of service and 1 for each year after, up to
 * the 54 that two months can hold. Each is a year sooner than the law’s, for
 * the leave due when that year ends.
 */
const extraDays = Array.from({ length: 29 }, (_, index) => ({
  months: (index + 3) * 12,
  allowance: 26 + index,
}));

export const gabon: CountryTemplate = {
  country: "GA",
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
          dayCount: { days: "exceptHolidaysAndRestDay", restDay: 7 },
          allowance: 24,
          steps: { countFrom: "reachedIn", list: extraDays },
          accrual: "monthly",
          canBeTaken: "nextYear",
          waitingPeriod: "none",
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
          allowanceForSeveral: 17,
          window: { opensWeeksBefore: 8, closes: { count: 17, unit: "weeks" } },
          mostBlocks: 1,
        },
      },
      paternity: {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "arrival",
          unit: "calendarDays",
          allowance: 3,
          allowanceForSeveral: null,
          window: { opensWeeksBefore: 0, closes: { count: 1, unit: "months" } },
          mostBlocks: 1,
        },
      },
      bereavement: "none",
      marriage: "none",
    },
  },
  about: {
    annual:
      "2 days for each month of work, to take after 12 months (arts. 222 and 224). Every day counts but Sundays and Holidays (art. 223). An order of 1980 adds 2 days from the fifth year of service and 1 for each year after. The Code caps the leave at two months, which hold at most 54 such days. Each Step is a year sooner than the law’s, as it counts for the leave due when that year ends. The right to take leave lasts 2 years (art. 225).",
    sickness:
      "Recorded and not counted: the 6 months in the Code are for one absence, and a longer illness only suspends the contract for longer (art. 54). They aren’t a limit over a year.",
    maternity:
      "14 weeks in a row: 6 before the expected date and 8 after the birth, and 3 more after it for twins or more (art. 208). The Window opens 2 weeks sooner, for a baby who comes late.",
    paternity:
      "3 days in a row, with the birth certificate. He tells the employer at least a month before the expected date (art. 54). The Code doesn’t say by when to take them.",
  },
  sources: [
    {
      url: "https://64695626-4c16-4c32-a051-0af78a00c561.filesusr.com/ugd/33bbf3_91e555b69c324ff3b948fc6fb105ab3d.pdf",
      what: "The common core of the collective agreements, of 6 February 1982, a scan, in French: art. 41, days for family events",
      kind: "secondary",
      checked,
    },
    {
      url: "https://faolex.fao.org/docs/pdf/gab208308.pdf",
      what: "Law 022/2021 of 19 November 2021, the Labour Code, Droit-Afrique’s copy in FAOLEX: arts. 1 to 1-2, 54, 55, 153, 208, 211, 220, 222 to 226 and 413",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.tagumjoel.com/wp-content/uploads/2026/10/Gabon-Loi-du-19-novembre-2021-portant-Code-du-travail-de-la-Rep.-Gabonaise.pdf",
      what: "The same Law in Journal officiel 139 of November 2021, on a lawyer’s site: arts. 54, 55, 208 and 222 to 225",
      kind: "statute",
      checked,
    },
    {
      url: "https://web.archive.org/web/20210127011853/https://www.legigabon.com/single-post/2018/09/15/presque-tout-savoir-sur-les-cong%C3%A9s-pay%C3%A9s",
      what: "LegiGabon, 2018, in a Web Archive copy of January 2021, as its site is gone: the days Order 31 of 21 November 1980 adds for service",
      kind: "secondary",
      checked,
    },
    {
      url: "https://www.teamed.global/country-hiring-guides/gabon",
      what: "A hiring guide of October 2026 that read the corrected text of May 2022: the same figures, and no new Code",
      kind: "secondary",
      checked,
    },
    {
      url: "https://gabonmediatime.com/code-du-travail-une-nouvelle-version-debarrassee-derreurs-materielles-disponible-au-journal-officiel/",
      what: "Gabon Media Time: a corrected text of the Code in Journal officiel 163 bis of 18 May 2022",
      kind: "secondary",
      checked,
    },
    {
      url: "https://www.paiegabon.com/documentation/convention-commerce",
      what: "A payroll site on the commerce agreement: its days for family events",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    "The Code sets no days for a death or a marriage. It says only that up to 10 days the employer has allowed for family events don’t come out of Annual leave (art. 223). Agreements for each sector set the days, and bind every employer in the sector (art. 153). Their common core of 1982 says these “may be granted”: 5 days for the death of a spouse, parent or child, 2 for a brother, sister or parent-in-law, 4 for the Worker’s own marriage, 2 for a child’s and 1 for a brother’s or sister’s (its art. 41). Turn on those Types with the days of the agreement that covers you.",
    "The days added for service come from a legal site’s account of Order 31 of 1980, not its text. It can be read as starting after 4 years or after 5: here it’s 4, which gives more. The Code itself leaves them to the rules in force or to agreements (art. 223). An agreement may give more.",
    "The Code was printed again with corrections in Journal officiel 163 bis of 18 May 2022, which couldn’t be opened. The text read is the first one. A guide that used the corrected text gives the same figures.",
    "15 Working days’ absence, unpaid unless agreed, when a spouse or child is ill or injured isn’t here: give it a Type of its own (art. 54).",
    "A sabbatical of up to 2 years, if both agree, and time each day to breastfeed for a year after returning aren’t here (arts. 54, 211 and 226).",
    "Civil servants aren’t under the Code, unless seconded to a business (art. 1-2).",
  ],
  forEachWorker: [
    "Couldn’t take Annual leave because of the employer or force majeure, and it lapsed: give it back with an Adjustment (art. 225).",
    "Is under 18: they earn 2 and a half days a month, so add 6 days of Annual leave with a Yearly addition. Its last Leave year is the one in which they turn 18.",
    "Is a mother with dependent children under 16: add 1 day of Annual leave for each child with a Yearly addition. Its last Leave year is the one in which that child turns 16. For a child born since the last Leave year ended, also add the day to the leave she takes this year with an Adjustment.",
    "Is ill because of the pregnancy or the birth, by a doctor’s certificate: add up to 3 weeks to her Maternity leave with an Adjustment that also makes its Window close later.",
    "Has her baby after the expected date: the weeks after the birth stay whole. Add the days it was late to her Maternity leave with an Adjustment.",
    "Was hired away from where they work: their leave is longer by the time it takes to travel there and back (art. 225). Add it with an Adjustment when they take the leave.",
  ],
};
