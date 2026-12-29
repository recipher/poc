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

/** What Xinjiang’s rules add to China’s. */
export const xinjiang: RegionTemplate = {
  country: "CN",
  region: "CN-XJ",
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
      paternity: paternityLeave(20, "days", 158),
      bereavement: "none",
      marriage: marriageLeave(23, "days"),
    },
  },
  about: {
    maternity:
      "The national 98 days and 60 more. Calendar days: rest days and Holidays count.",
    paternity: "20 Working days. Rest days and Holidays aren’t counted.",
    marriage:
      "The national 3 days and 20 more, in Working days. Rest days and Holidays aren’t counted.",
  },
  sources: [
    {
      url: "https://wjw.xinjiang.gov.cn/hfpc/zcwj/202206/08522918e7484cdc9813a66a90635d3b.shtml",
      what: "Xinjiang’s population and family planning regulations, art. 20: the health commission’s copy",
      kind: "statute",
      checked,
    },
    {
      url: "https://wjw.xinjiang.gov.cn/hfpc/c115487/202509/0f79796e82164bc1b95800b8bbd224f4.shtml",
      what: "The health commission, September 2025: which days count",
      kind: "official",
      checked,
    },
    {
      url: "https://www.hrloo.com/news/285868.html",
      what: "An HR site quoting the notice of 2017 on which days count",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    withinBirthRules,
    "The region’s own public holidays aren’t counted either. Holidays has to hold them for that.",
    "That Marriage leave is in Working days rests on an HR site: the notice it quotes couldn’t be opened.",
    childcareLeave,
  ],
  forEachWorker: [
    ...nationalExtras,
    giveChildcareLeave("at least 10 Working days"),
  ],
};
