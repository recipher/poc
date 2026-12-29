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

/** What Shandong’s rules add to China’s. */
export const shandong: RegionTemplate = {
  country: "CN",
  region: "CN-SD",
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
      paternity: paternityLeave(15, "days", 158),
      bereavement: "none",
      marriage: marriageLeave(15, "days", {
        withCheckUp: 18,
        deadline: withinAYear,
      }),
    },
  },
  about: {
    maternity:
      "The national 98 days and 60 more. Calendar days: rest days and Holidays count.",
    paternity:
      "At least 15 Working days, during the mother’s leave. Rest days and Holidays aren’t counted.",
    marriage:
      "15 Working days in all, the national 3 among them, and 18 after a premarital medical check. Rest days and Holidays aren’t counted. Usually taken within a year of registering.",
  },
  sources: [
    {
      url: "https://www.yantai.gov.cn/art/2025/6/11/art_86570_3271411.html",
      what: "Shandong’s population and family planning regulations as amended in 2025, art. 26: Yantai’s copy",
      kind: "statute",
      checked,
    },
    {
      url: "https://m.thepaper.cn/baijiahao_30081197",
      what: "The decision of January 2025 that amends them: a news site’s copy",
      kind: "statute",
      checked,
    },
    {
      url: "https://wsjkw.weihai.gov.cn/art/2025/1/24/art_29397_5277465.html",
      what: "The guidance of 2025 on which days count: Weihai’s copy",
      kind: "official",
      checked,
    },
    {
      url: "https://www.bjnews.com.cn/detail/1793505613019927.html",
      what: "A newspaper on the notice of October 2026, with the same amounts",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [withinBirthRules, childcareLeave],
  forEachWorker: [
    ...nationalExtras,
    giveChildcareLeave("at least 10 Working days"),
  ],
};
