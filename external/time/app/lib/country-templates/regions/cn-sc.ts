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

/** What Sichuan’s rules add to China’s. */
export const sichuan: RegionTemplate = {
  country: "CN",
  region: "CN-SC",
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
      paternity: paternityLeave(30, "calendarDays", 188),
      bereavement: "none",
      marriage: marriageLeave(20, "calendarDays", {
        withCheckUp: 25,
        deadline: withinAYear,
      }),
    },
  },
  about: {
    maternity:
      "The national 98 days and 90 more. Calendar days: rest days and Holidays count.",
    paternity:
      "30 calendar days, during the mother’s leave: rest days and Holidays count.",
    marriage:
      "20 calendar days in all, the national 3 among them, and 25 after a premarital medical check: rest days and Holidays count. For those who registered from 28 November 2024, to take within a year of it.",
  },
  sources: [
    {
      url: "https://epaper.scdaily.cn/shtml/scrb/20251207/1065217.html",
      what: "Sichuan’s population and family planning regulations as amended in November 2025, art. 24: Sichuan Daily’s copy",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.leshan.gov.cn/lsswszf/yqhy/750083955241029.html",
      what: "The health commission: all three in calendar days. Leshan’s copy",
      kind: "official",
      checked,
    },
    {
      url: "https://cbgc.scol.com.cn/news/7003200",
      what: "A news site on the guidance: a year to take Marriage leave",
      kind: "secondary",
      checked,
    },
    {
      url: "https://www.xinhuanet.com/20251128/e48d00be3e11486f91e5073999d5a2fc/c.html",
      what: "Xinhua on the amendment",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    withinBirthRules,
    "A third child gives 30 days more if the employer agrees. That’s by agreement, so it isn’t here.",
    "Another provincial rule gives a month more for breastfeeding alone. Whether it adds to the 188 days wasn’t settled, so it isn’t here.",
    "The guidance itself couldn’t be opened. Newspapers quote it.",
    childcareLeave,
  ],
  forEachWorker: [...nationalExtras, giveChildcareLeave("10 Working days")],
};
