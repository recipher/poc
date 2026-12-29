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

/** What Jiangsu’s rules add to China’s. */
export const jiangsu: RegionTemplate = {
  country: "CN",
  region: "CN-JS",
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
      paternity: paternityLeave(15, "calendarDays", 158, {
        days: "exceptHolidays",
      }),
      bereavement: "none",
      marriage: marriageLeave(13, "calendarDays", {
        dayCount: { days: "exceptHolidays" },
      }),
    },
  },
  about: {
    maternity:
      "The national 98 days and 60 more. Calendar days: rest days count, and Holidays don’t.",
    paternity:
      "15 days, during the mother’s leave. Calendar days: rest days count, and Holidays don’t.",
    marriage:
      "The national 3 days and 10 more. Calendar days: rest days count, and Holidays don’t.",
  },
  sources: [
    {
      url: "https://www.fadada.com/article/Basics-017177",
      what: "Jiangsu’s population and family planning regulations, art. 24: Fadada’s copy",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.fadada.com/article/Basics-007222",
      what: "The government’s plan of 2022, quoted: 158 and 15 days",
      kind: "secondary",
      checked,
    },
    {
      url: "https://www.liyang.gov.cn/html/czly/2022/AQCFAJNF_0802/29993.html",
      what: "The medical insurance bureau: 158 days, and 15 more for each further child",
      kind: "official",
      checked,
    },
    {
      url: "https://m.thepaper.cn/baijiahao_17015974",
      what: "Wuxi’s labour bureau on which days count",
      kind: "secondary",
      checked,
    },
    {
      url: "https://m.gmw.cn/2026-07/19/content_1304534865.htm",
      what: "A newspaper, July 2026: Holidays put Marriage leave back",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    withinBirthRules,
    "Holidays put back the 60 added days of Maternity leave, and by one reading not the first 98. A Type has one way of counting, so here they put all of it back, which never gives less.",
    "Nanjing gives 15 days of Marriage leave. An Account Policy is the place for it.",
    "Newspapers say Bereavement leave covers a partner’s parents too. The notice wasn’t read, so it’s left to China’s own template.",
    childcareLeave,
  ],
  forEachWorker: [...nationalExtras, giveChildcareLeave("10 days")],
};
