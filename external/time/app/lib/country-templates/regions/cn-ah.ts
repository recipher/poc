import {
  childcareLeave,
  marriageLeave,
  maternityLeave,
  nationalExtras,
  paternityLeave,
  withinBirthRules,
} from "../chinese-settings.ts";
import type { RegionTemplate } from "../template.ts";

/** The day each source here was opened. */
const checked = "2026-12-29";

/** What Anhui’s rules add to China’s. */
export const anhui: RegionTemplate = {
  country: "CN",
  region: "CN-AH",
  version: 1,
  lawAsOf: "2027-01-01",
  grade: "fits",
  setup: {
    leaveYear: null,
    holidays: null,
    timesheet: null,
    entries: {
      annual: "none",
      sickness: "none",
      maternity: maternityLeave(158, { dayCount: { days: "exceptHolidays" } }),
      paternity: paternityLeave(30, "calendarDays", 158, {
        days: "exceptHolidays",
      }),
      bereavement: "none",
      marriage: marriageLeave(13, "calendarDays", {
        dayCount: { days: "exceptHolidays" },
      }),
    },
  },
  about: {
    maternity:
      "The national 98 days and 60 more. Calendar days: rest days count, and Holidays don’t.",
    paternity:
      "30 days, during the mother’s leave. Calendar days: rest days count, and Holidays don’t.",
    marriage:
      "The national 3 days and 10 more. Calendar days: rest days count, and Holidays don’t. A couple marrying each other again have only the national 3.",
  },
  sources: [
    {
      url: "https://www.fadada.com/article/Basics-017179",
      what: "Anhui’s population and family planning regulations, arts. 31 and 32: Fadada’s copy",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.wuhu.gov.cn/openness/public/6596211/37372111.html",
      what: "Wuhu on the province’s notice: which days count",
      kind: "official",
      checked,
    },
    {
      url: "https://www.ningguo.gov.cn/OpennessContent/show/3429110.html",
      what: "Ningguo on the same notice",
      kind: "official",
      checked,
    },
  ],
  cannotHold: [
    withinBirthRules,
    "The province’s own notice couldn’t be opened. Two of its places quote it alike.",
    childcareLeave,
  ],
  forEachWorker: [
    ...nationalExtras,
    "Has a child under 6: the law gives them 10 Working days a year of childcare leave. Add a Type for it to this Policy, or agree it apart.",
  ],
};
