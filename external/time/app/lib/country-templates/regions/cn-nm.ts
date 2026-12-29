import {
  childcareLeave,
  giveChildcareLeave,
  marriageLeave,
  maternityLeave,
  maternityUnitNotStated,
  nationalExtras,
  paternityLeave,
  unitNotStated,
  withinBirthRules,
} from "../chinese-settings.ts";
import type { RegionTemplate } from "../template.ts";

/** The day each source here was opened. */
const checked = "2026-12-29";

/** What Inner Mongolia’s rules add to China’s. */
export const innerMongolia: RegionTemplate = {
  country: "CN",
  region: "CN-NM",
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
      marriage: marriageLeave(18, "days"),
    },
  },
  about: {
    maternity:
      "The national 98 days and 60 more for a first or second child, or 90 more for a third, in calendar days. As set here, rest days count and Holidays don’t.",
    paternity: "25 Working days.",
    marriage: "The national 3 days and 15 more, in Working days.",
  },
  sources: [
    {
      url: "https://office.imu.edu.cn/info/1124/1092.htm",
      what: "Inner Mongolia’s population and family planning regulations, art. 30: a university’s copy",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.fadada.com/article/Basics-017151",
      what: "The same: Fadada’s copy",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.nmgfy.com/m/yygl/info/1568.html",
      what: "A hospital’s rules for its own staff, which count every day",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    "Maternity leave is 158 days for a first or second child, and 188 for a third. A Policy can’t tell these births apart, so the difference is for each Worker, below.",
    withinBirthRules,
    unitNotStated("Paternity or Marriage leave"),
    maternityUnitNotStated,
    childcareLeave,
  ],
  forEachWorker: [
    ...nationalExtras,
    "Has a third child: add 30 calendar days to their Maternity leave with an Adjustment.",
    giveChildcareLeave("10 days"),
  ],
};
