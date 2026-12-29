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

/** What Yunnan’s rules add to China’s. */
export const yunnan: RegionTemplate = {
  country: "CN",
  region: "CN-YN",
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
      paternity: paternityLeave(30, "days", 158),
      bereavement: "none",
      marriage: marriageLeave(18, "days"),
    },
  },
  about: {
    maternity:
      "The national 98 days and 60 more. In calendar days. As set here, rest days count and Holidays don’t.",
    paternity: "30 Working days, during the mother’s leave.",
    marriage: "The national 3 days and 15 more, in Working days.",
  },
  sources: [
    {
      url: "https://www.fadada.com/article/Basics-017174",
      what: "Yunnan’s population and family planning regulations, art. 18: Fadada’s copy",
      kind: "statute",
      checked,
    },
    {
      url: "https://yncn.gov.cn/info/21474/8708180.htm",
      what: "The notice on carrying them out: Changning county’s copy",
      kind: "official",
      checked,
    },
    {
      url: "https://www.yn.gov.cn/zwgk/zcjd/zwgkzcwd/lywd/202602/t20260205_2942656.html",
      what: "The provincial government, February 2026: 30 days at once, during the mother’s leave",
      kind: "official",
      checked,
    },
  ],
  cannotHold: [
    withinBirthRules,
    unitNotStated("Paternity or Marriage leave"),
    maternityUnitNotStated,
    childcareLeave,
  ],
  forEachWorker: [
    ...nationalExtras,
    giveChildcareLeave("10 Working days, or 15 with two children under 3,"),
  ],
};
