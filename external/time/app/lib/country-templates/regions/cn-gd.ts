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

/** What Guangdong’s rules add to China’s. */
export const guangdong: RegionTemplate = {
  country: "CN",
  region: "CN-GD",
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
      maternity: maternityLeave(178),
      paternity: paternityLeave(15, "calendarDays", 178),
      bereavement: "none",
      marriage: "none",
    },
  },
  about: {
    maternity:
      "The national 98 days and 80 more. Calendar days: rest days and Holidays count.",
    paternity: "15 days. Calendar days: rest days and Holidays count.",
  },
  sources: [
    {
      url: "http://www.zs.gov.cn/zsmzz/gkmlpt/content/2/2337/post_2337353.html",
      what: "The province’s rules on leave of 2023, points 3 to 13: Zhongshan’s copy",
      kind: "official",
      checked,
    },
    {
      url: "https://www.fadada.com/article/Basics-017184",
      what: "Guangdong’s population and family planning regulations, art. 30: Fadada’s copy",
      kind: "statute",
      checked,
    },
    {
      url: "https://m.gmw.cn/2026-12/04/content_1304591769.htm",
      what: "A newspaper, December 2026: longer Marriage leave is only planned",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    withinBirthRules,
    "The province gives 3 calendar days for a marriage or a death, which is no more than China’s own template gives, so both are left to it.",
    "Shenzhen has rules of its own, which weren’t read. An Account Policy is the place for them.",
    childcareLeave,
  ],
  forEachWorker: [
    "Has a difficult birth: add 30 calendar days to their Maternity leave with an Adjustment.",
    nationalExtras[1],
    giveChildcareLeave("10 days"),
  ],
};
