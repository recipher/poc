import {
  childcareLeave,
  marriageLeave,
  maternityLeave,
  nationalExtras,
  paternityLeave,
  unitNotStated,
  withinBirthRules,
} from "../chinese-settings.ts";
import type { RegionTemplate } from "../template.ts";

/** The day each source here was opened. */
const checked = "2026-12-29";

/** What Qinghai’s rules add to China’s. */
export const qinghai: RegionTemplate = {
  country: "CN",
  region: "CN-QH",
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
      maternity: maternityLeave(188),
      paternity: paternityLeave(15, "calendarDays", 188),
      bereavement: "none",
      marriage: marriageLeave(15, "days"),
    },
  },
  about: {
    maternity:
      "The national 98 days and 90 more. Calendar days: rest days and Holidays count.",
    paternity:
      "15 calendar days, during the mother’s leave: rest days and Holidays count.",
    marriage: "15 Working days in all, the national 3 among them.",
  },
  sources: [
    {
      url: "https://www.fadada.com/article/Basics-017147",
      what: "Qinghai’s population and family planning regulations, art. 16: Fadada’s copy",
      kind: "statute",
      checked,
    },
    {
      url: "http://www.cnr.cn/qhfw/jjqh/20211203/t20211203_525677661.shtml",
      what: "The health commission’s answers, as China National Radio gives them: 188 and 15 days, counting every day",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    withinBirthRules,
    unitNotStated("Marriage leave"),
    childcareLeave,
  ],
  forEachWorker: [
    ...nationalExtras,
    "Has a child under 3: the province encourages employers to give each parent 15 days a year of childcare leave, and doesn’t ask it. Where one does, add a Type for it to this Policy.",
  ],
};
