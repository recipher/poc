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

/** What Hebei’s rules add to China’s. */
export const hebei: RegionTemplate = {
  country: "CN",
  region: "CN-HE",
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
      paternity: paternityLeave(15, "days", 158),
      bereavement: "none",
      marriage: marriageLeave(18, "days"),
    },
  },
  about: {
    maternity:
      "The national 98 days and 60 more for a first or second child, or 90 more from the third, in calendar days. As set here, rest days count and Holidays don’t.",
    paternity: "15 Working days.",
    marriage: "The national 3 days and 15 more, in Working days.",
  },
  sources: [
    {
      url: "https://www.fadada.com/article/Basics-017175",
      what: "Hebei’s population and family planning regulations, art. 25: Fadada’s copy",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.hbrd.gov.cn/system/2021/11/26/100822890.shtml",
      what: "The provincial People’s Congress on the amendment of 2021",
      kind: "official",
      checked,
    },
    {
      url: "https://news.qq.com/rain/a/20261203A0EYO900",
      what: "A news site, December 2026: the same amounts",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    "Maternity leave is 158 days for a first or second child, and 188 from the third. A Policy can’t tell these births apart, so the difference is for each Worker, below.",
    withinBirthRules,
    unitNotStated("Paternity or Marriage leave"),
    maternityUnitNotStated,
    childcareLeave,
  ],
  forEachWorker: [
    ...nationalExtras,
    "Has a third or later child: add 30 calendar days to their Maternity leave with an Adjustment.",
    giveChildcareLeave("10 days"),
  ],
};
