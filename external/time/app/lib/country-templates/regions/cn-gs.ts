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

/** What Gansu’s rules add to China’s. */
export const gansu: RegionTemplate = {
  country: "CN",
  region: "CN-GS",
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
      maternity: maternityLeave(180, { dayCount: { days: "exceptHolidays" } }),
      paternity: paternityLeave(30, "days", 180),
      bereavement: "none",
      marriage: marriageLeave(30, "days"),
    },
  },
  about: {
    maternity:
      "180 days in all, the national 98 among them, in calendar days. As set here, rest days count and Holidays don’t.",
    paternity: "30 Working days.",
    marriage: "30 Working days in all, the national 3 among them.",
  },
  sources: [
    {
      url: "https://www.jingyuan.gov.cn/zfxxgk/bmhxzxxgk/xzxxgk/smx/fdzdgknr/shfl/art/2024/art_b40b381b34484b0883595831d85b34bc.html",
      what: "Jingyuan county, 2024, quoting art. 18 of the regulations",
      kind: "official",
      checked,
    },
    {
      url: "https://www.fadada.com/article/Basics-017183",
      what: "Gansu’s population and family planning regulations, art. 18: Fadada’s copy",
      kind: "statute",
      checked,
    },
    {
      url: "http://www.xibeizixun.com/index.php/post/61.html",
      what: "A guide on a difficult birth and on several children",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    withinBirthRules,
    unitNotStated("Paternity or Marriage leave"),
    maternityUnitNotStated,
    "That a difficult birth and each further child add 15 days to the 180 rests on a guide.",
    childcareLeave,
  ],
  forEachWorker: [...nationalExtras, giveChildcareLeave("15 days")],
};
