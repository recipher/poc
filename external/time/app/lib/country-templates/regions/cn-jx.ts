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

/** What Jiangxi’s rules add to China’s. */
export const jiangxi: RegionTemplate = {
  country: "CN",
  region: "CN-JX",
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
      maternity: maternityLeave(188, { dayCount: { days: "exceptHolidays" } }),
      paternity: paternityLeave(30, "days", 188),
      bereavement: "none",
      marriage: marriageLeave(18, "days"),
    },
  },
  about: {
    maternity:
      "The national 98 days and 90 more. In calendar days. As set here, rest days count and Holidays don’t.",
    paternity: "30 Working days.",
    marriage:
      "The national 3 days and 15 more, in Working days. Marrying the same person again doesn’t count.",
  },
  sources: [
    {
      url: "https://www.fadada.com/article/detail-14005",
      what: "Jiangxi’s population and family planning regulations, art. 31: Fadada’s copy",
      kind: "statute",
      checked,
    },
    {
      url: "https://m.thepaper.cn/baijiahao_15343313",
      what: "A news site on the guidance: 18, 188 and 30 days",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    withinBirthRules,
    unitNotStated("Paternity or Marriage leave"),
    maternityUnitNotStated,
    "The province’s own guidance couldn’t be opened.",
    childcareLeave,
  ],
  forEachWorker: [...nationalExtras, giveChildcareLeave("10 Working days")],
};
