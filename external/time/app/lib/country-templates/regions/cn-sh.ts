import {
  childcareLeave,
  giveChildcareLeave,
  marriageLeave,
  maternityLeave,
  nationalExtras,
  paternityLeave,
  withinBirthRules,
} from "../chinese-settings.ts";
import type { RegionTemplate } from "../template.ts";

/** The day each source here was opened. */
const checked = "2026-12-29";

/** What Shanghai’s rules add to China’s. */
export const shanghai: RegionTemplate = {
  country: "CN",
  region: "CN-SH",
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
      paternity: paternityLeave(10, "calendarDays", 158, {
        days: "exceptHolidays",
      }),
      bereavement: "none",
      marriage: marriageLeave(10, "calendarDays", {
        dayCount: { days: "exceptHolidays" },
      }),
    },
  },
  about: {
    maternity:
      "The national 98 days and 60 more. Calendar days: rest days count, and Holidays don’t.",
    paternity:
      "10 calendar days in one run, during the mother’s leave: rest days count, and Holidays don’t.",
    marriage:
      "The national 3 days and 7 more. Calendar days: rest days count, and Holidays don’t.",
  },
  sources: [
    {
      url: "https://www.shanghai.gov.cn/jcsfbrkcqjhfzzh/20230621/c440fb200a9b48da87aed931e369792f.html",
      what: "Shanghai’s population and family planning regulations, art. 31",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.shanghai.gov.cn/202223zfwj/20221212/4fb9a6fca5974f4c833951efa10f3c9a.html",
      what: "The government’s Provisions, art. 2: Holidays put the added days back",
      kind: "official",
      checked,
    },
    {
      url: "https://news.qq.com/rain/a/20250418A04R7900",
      what: "A worked example, April 2025",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    withinBirthRules,
    "Holidays count in the first 98 days of Maternity leave, but not in the 60 after them. A Type has one way of counting, so here they count in neither, which never gives less.",
    childcareLeave,
  ],
  forEachWorker: [
    ...nationalExtras,
    giveChildcareLeave("5 days for each child"),
  ],
};
