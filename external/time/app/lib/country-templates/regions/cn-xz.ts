import {
  childcareLeave,
  giveChildcareLeave,
  maternityLeave,
  paternityLeave,
  unitNotStated,
  withinBirthRules,
} from "../chinese-settings.ts";
import type { RegionTemplate } from "../template.ts";

/** The day each source here was opened. */
const checked = "2026-12-29";

/** What Tibet’s rules add to China’s. */
export const tibet: RegionTemplate = {
  country: "CN",
  region: "CN-XZ",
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
      maternity: maternityLeave(366, { sameForSeveral: true }),
      paternity: paternityLeave(30, "days", 366),
      bereavement: "none",
      marriage: "none",
    },
  },
  about: {
    maternity:
      "A year for each birth, the national 98 days among them, so 366 calendar days here, the longest a year can be. A difficult birth, or two children, give no more.",
    paternity: "30 Working days.",
  },
  sources: [
    {
      url: "https://zc.51shebao.com/detail/823121",
      what: "The notice of 2017 by the region’s health and labour departments: an HR firm’s copy",
      kind: "secondary",
      checked,
    },
    {
      url: "http://wjw.xizang.gov.cn/xwzx/wsjkdt/202303/t20230315_346136.html",
      what: "The health commission on the plan of 2023 for a third child",
      kind: "official",
      checked,
    },
    {
      url: "https://news.ifeng.com/c/8cHy8xQNzdN",
      what: "A news site: national law dropped late marriage in 2015",
      kind: "secondary",
      checked,
    },
    {
      url: "https://m.jiehun.com.cn/baike/article8411/",
      what: "A wedding site quoting the rule of 1992",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    "The year and the 30 days are for Workers with Tibet household registration. Time can’t tell, so everyone has them here. Others are owed the national 98 days of Maternity leave and no Paternity leave.",
    withinBirthRules,
    unitNotStated("Paternity leave"),
    "All this rests on a notice of 2017 as an HR firm copies it. No regulations of Tibet’s own could be opened.",
    "A plan of 2023 gives a year and a half for a third child above 4,000 metres or in a border county. Whether it binds private employers wasn’t settled, so it isn’t here.",
    "A rule of 1992 gives a week more for a late marriage. National law has dropped late marriage, so Marriage leave is left to China’s own template.",
    childcareLeave,
  ],
  forEachWorker: [
    "Ends a year of Maternity leave: the notice gives them no Annual leave in that calendar year. Time still does, so agree it.",
    giveChildcareLeave("15 days"),
  ],
};
