import {
  childcareLeave,
  giveChildcareLeave,
  marriageLeave,
  maternityLeave,
  maternityUnitNotStated,
  nationalExtras,
  paternityLeave,
  unitNotStated,
  withinAYear,
  withinBirthRules,
} from "../chinese-settings.ts";
import type { RegionTemplate } from "../template.ts";

/** The day each source here was opened. */
const checked = "2026-12-29";

/** What Guangxi’s rules add to China’s. */
export const guangxi: RegionTemplate = {
  country: "CN",
  region: "CN-GX",
  version: 1,
  lawAsOf: "2027-01-01",
  grade: "workaround",
  setup: {
    leaveYear: null,
    holidays: null,
    timesheet: null,
    entries: {
      annual: "none",
      sickness: "none",
      maternity: maternityLeave(158, { dayCount: { days: "exceptHolidays" } }),
      paternity: paternityLeave(25, "days", 158),
      bereavement: "none",
      marriage: marriageLeave(18, "calendarDays", { deadline: withinAYear }),
    },
  },
  about: {
    maternity:
      "The national 98 days and 60 more for a first child, 70 for a second or 80 for a third, in calendar days. As set here, rest days count and Holidays don’t.",
    paternity: "25 Working days after the birth.",
    marriage:
      "The national 3 days and 15 more, for those who registered from 24 September 2026. Calendar days: rest days and Holidays count. To take within a year of registering.",
  },
  sources: [
    {
      url: "https://www.sohu.com/a/1082641340_121106875",
      what: "Guangxi’s population and family planning regulations as amended in September 2026, art. 27: a copy on Sohu",
      kind: "statute",
      checked,
    },
    {
      url: "http://www.yfq.gov.cn/hdhy/zcjd/zcjd_60808/202611/t20261123_3817953.shtml",
      what: "The health commission’s notice of October 2026: Yufeng district’s copy",
      kind: "official",
      checked,
    },
    {
      url: "https://m.21jingji.com/article/20261207/herald/93ba3088a0067db2bea42a6d30322c2a.html",
      what: "A newspaper on its press conference: Marriage leave in calendar days",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    "Maternity leave is 158 days for a first child, 168 for a second and 178 for a third. A Policy can’t tell these births apart, so the difference is for each Worker, below.",
    withinBirthRules,
    unitNotStated("Paternity leave"),
    maternityUnitNotStated,
    childcareLeave,
  ],
  forEachWorker: [
    ...nationalExtras,
    "Has a second child: add 10 calendar days to their Maternity leave with an Adjustment, and 20 for a third.",
    "Registered their marriage before 24 September 2026: they have 3 days of Marriage leave, not 18.",
    "Goes with the mother to antenatal visits: the law gives 5 days for them, apart from Paternity leave, whose Window opens too late for most. Agree them apart.",
    giveChildcareLeave("10 days"),
  ],
};
