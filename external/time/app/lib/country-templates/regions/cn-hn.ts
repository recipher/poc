import {
  childcareLeave,
  giveChildcareLeave,
  maternityLeave,
  nationalExtras,
  paternityLeave,
  withinBirthRules,
} from "../chinese-settings.ts";
import type { RegionTemplate } from "../template.ts";

/** The day each source here was opened. */
const checked = "2026-12-29";

/** What Hunan’s rules add to China’s. */
export const hunan: RegionTemplate = {
  country: "CN",
  region: "CN-HN",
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
      paternity: paternityLeave(20, "calendarDays", 158),
      bereavement: "none",
      marriage: "none",
    },
  },
  about: {
    maternity:
      "The national 98 days and 60 more. Calendar days: rest days and Holidays count.",
    paternity: "20 days. Calendar days: rest days and Holidays count.",
  },
  sources: [
    {
      url: "https://www.fadada.com/article/Basics-017180",
      what: "Hunan’s population and family planning regulations, art. 16, as of 2021: Fadada’s copy",
      kind: "statute",
      checked,
    },
    {
      url: "http://xxjsx.org.cn/e/action/ShowInfo.php?classid=60&id=863",
      what: "The government’s measures of October 2025: a family planning association’s copy",
      kind: "official",
      checked,
    },
    {
      url: "https://www.hunan.gov.cn/hnszf/hnyw/zwdt/202511/t20251101_33839561.html",
      what: "The provincial government: longer leave is encouraged, and an amendment is on its way",
      kind: "official",
      checked,
    },
    {
      url: "https://www.hunan.gov.cn/hnszf/xxgk/jd/sp/202511/t20251110_33846033.html",
      what: "The provincial government on Maternity leave: which days count",
      kind: "official",
      checked,
    },
    {
      url: "http://www.hunan.gov.cn/hnszf/hdjl/wxszsjh/xjgs/202201/t20220124_100038300.html",
      what: "The provincial government on Paternity leave: which days count",
      kind: "official",
      checked,
    },
  ],
  cannotHold: [
    withinBirthRules,
    "Since October 2025 the government encourages employers to give 188 days of Maternity leave and 20 of Marriage leave. The law still asks for 158 and the national 3, so those are what’s here. An amendment is being prepared.",
    "The regulations were last changed in May 2023, in a version that couldn’t be opened. Official pages of 2025 give the same amounts.",
    childcareLeave,
  ],
  forEachWorker: [
    ...nationalExtras,
    "Has an employer that gives the 188 days the government encourages: add 30 calendar days to their Maternity leave with an Adjustment.",
    giveChildcareLeave("10 Working days"),
  ],
};
