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

/** What Beijing’s rules add to China’s. */
export const beijing: RegionTemplate = {
  country: "CN",
  region: "CN-BJ",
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
      marriage: marriageLeave(10, "days"),
    },
  },
  about: {
    maternity:
      "The national 98 days and 60 more. Calendar days: rest days and Holidays count.",
    paternity: "15 days. Calendar days: rest days and Holidays count.",
    marriage:
      "The national 3 days and 7 more, in Working days. Rest days and Holidays aren’t counted.",
  },
  sources: [
    {
      url: "https://www.fadada.com/article/Basics-017171",
      what: "Beijing’s population and family planning regulations, arts. 16 and 19: Fadada’s copy",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.bjfsh.gov.cn/zsk/zcwd/202504/t20250416_40088041.shtml",
      what: "Fangshan district, April 2025: Marriage leave is in working days",
      kind: "official",
      checked,
    },
    {
      url: "https://www.sohu.com/a/999018007_121306403",
      what: "An article quoting the health commission on calendar days",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    withinBirthRules,
    "The health commission’s own page on which days count couldn’t be opened. Others quote it alike.",
    childcareLeave,
  ],
  forEachWorker: [
    ...nationalExtras,
    "Gives some of the 60 added days to the father, if both employers agree: move them from her Maternity leave to his Paternity leave with an Adjustment to each.",
    giveChildcareLeave("5 Working days"),
  ],
};
