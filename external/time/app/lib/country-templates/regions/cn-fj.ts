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

/** What Fujian’s rules add to China’s. */
export const fujian: RegionTemplate = {
  country: "CN",
  region: "CN-FJ",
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
      maternity: maternityLeave(158),
      paternity: paternityLeave(15, "calendarDays", 158),
      bereavement: "none",
      marriage: marriageLeave(15, "calendarDays"),
    },
  },
  about: {
    maternity:
      "158 to 180 days in all, the national 98 among them: the employer picks, so it’s the least here. Calendar days: rest days and Holidays count.",
    paternity: "15 days. Calendar days: rest days and Holidays count.",
    marriage:
      "15 days in all, the national 3 among them. Calendar days: rest days and Holidays count.",
  },
  sources: [
    {
      url: "https://wjw.fujian.gov.cn/xxgk/zfxxgkzl/zfxxgkml/yjda/rddbjy/202204/P020221129644472002974.pdf",
      what: "The health commission, quoting art. 24 of the regulations",
      kind: "official",
      checked,
    },
    {
      url: "https://www.fadada.com/article/Basics-017150",
      what: "Fujian’s population and family planning regulations, art. 24: Fadada’s copy",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.fadada.com/article/detail-3332",
      what: "Fujian’s regulations on women workers, art. 13: Fadada’s copy",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.fuzhou.gov.cn/zgfzzt/swjw/jdhy/zcjd/202312/t20231212_4735919.htm",
      what: "Fuzhou’s health commission on which days count",
      kind: "official",
      checked,
    },
  ],
  cannotHold: [
    withinBirthRules,
    "That 15 days more for two children are added to the 158 is our reading: the rules read don’t say.",
    "The answer on which days count was given in 2016, before the present rules, which have the same amounts.",
    childcareLeave,
  ],
  forEachWorker: [
    ...nationalExtras,
    "Has an employer that gives more than 158 days: add the rest, up to 22 calendar days, to their Maternity leave with an Adjustment.",
    giveChildcareLeave("10 Working days"),
  ],
};
