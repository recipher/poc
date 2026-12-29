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

/** What Henan’s rules add to China’s. */
export const henan: RegionTemplate = {
  country: "CN",
  region: "CN-HA",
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
      maternity: maternityLeave(190, { dayCount: { days: "exceptHolidays" } }),
      paternity: paternityLeave(31, "calendarDays", 190, {
        days: "exceptHolidays",
      }),
      bereavement: "none",
      marriage: marriageLeave(21, "calendarDays", { withCheckUp: 28 }),
    },
  },
  about: {
    maternity:
      "The national 98 days and three months more, in calendar days, so 190 here, the longest that can be. As set here, rest days count and Holidays don’t.",
    paternity:
      "One month, so 31 calendar days here, the longest a month can be. As set here, rest days count and Holidays don’t.",
    marriage:
      "The national 3 days and 18 more, and 28 in all after a premarital medical check. Calendar days: rest days and Holidays count, by a government helpline’s answer.",
  },
  sources: [
    {
      url: "https://www.chinanews.com.cn/sh/2025/07-18/10449850.shtml",
      what: "China News Service, July 2025, quoting art. 25 of the regulations",
      kind: "secondary",
      checked,
    },
    {
      url: "https://wjw.zhengzhou.gov.cn/mailbox/info.jspx?id=278679&seacode=",
      what: "Zhengzhou’s health commission: the same words",
      kind: "official",
      checked,
    },
    {
      url: "https://news.sina.cn/2024-11-21/detail-incwvcmq1390240.d.html?vt=4",
      what: "A newspaper on a helpline that says every day of Marriage leave counts",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    withinBirthRules,
    "The regulations as amended in 2021 couldn’t be opened whole. Their article on leave was read as quoted.",
    "The rules read don’t say whether Holidays put Maternity or Paternity leave back. Here they do, which never gives less.",
    childcareLeave,
  ],
  forEachWorker: [...nationalExtras, giveChildcareLeave("10 days")],
};
