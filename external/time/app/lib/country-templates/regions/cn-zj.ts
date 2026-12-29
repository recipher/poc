import {
  childcareLeave,
  giveChildcareLeave,
  marriageLeave,
  maternityLeave,
  nationalExtras,
  paternityLeave,
  withinAYear,
  withinBirthRules,
} from "../chinese-settings.ts";
import type { RegionTemplate } from "../template.ts";

/** The day each source here was opened. */
const checked = "2026-12-29";

/** What Zhejiang’s rules add to China’s. */
export const zhejiang: RegionTemplate = {
  country: "CN",
  region: "CN-ZJ",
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
      maternity: maternityLeave(158),
      paternity: paternityLeave(15, "days", 158),
      bereavement: "none",
      marriage: marriageLeave(13, "days", { deadline: withinAYear }),
    },
  },
  about: {
    maternity:
      "The national 98 days and 60 more for a first child, or 90 more for a second or third. Calendar days: rest days and Holidays count.",
    paternity:
      "15 Working days, during the mother’s leave. Rest days and Holidays aren’t counted.",
    marriage:
      "13 Working days in all, the national 3 among them. Rest days and Holidays aren’t counted. To take within a year of registering, or half a year more by agreement.",
  },
  sources: [
    {
      url: "https://www.fadada.com/article/Basics-017178",
      what: "Zhejiang’s population and family planning regulations, art. 22: Fadada’s copy",
      kind: "statute",
      checked,
    },
    {
      url: "http://news.cnnb.com.cn/system/2024/10/10/030620325.shtml",
      what: "Zhejiang’s Provisions on Marriage Leave of 2024, arts. 2, 3, 5 and 6: a news site’s copy",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.sohu.com/a/1042553260_121123745",
      what: "An article of 2026 on which days Paternity leave counts",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    "A second or third child gives 188 days of Maternity leave, and a first 158. A Policy can’t tell them apart, so the difference is for each Worker, below.",
    withinBirthRules,
    "That Paternity leave is in Working days rests on others’ articles: the health commission’s answers couldn’t be opened.",
    childcareLeave,
  ],
  forEachWorker: [
    ...nationalExtras,
    "Has a second or third child: add 30 calendar days to their Maternity leave with an Adjustment.",
    giveChildcareLeave("10 Working days"),
  ],
};
