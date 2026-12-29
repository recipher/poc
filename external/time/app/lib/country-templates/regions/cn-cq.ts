import {
  childcareLeave,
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

/** What Chongqing’s rules add to China’s. */
export const chongqing: RegionTemplate = {
  country: "CN",
  region: "CN-CQ",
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
      paternity: paternityLeave(20, "calendarDays", 178),
      bereavement: "none",
      marriage: marriageLeave(15, "calendarDays", { deadline: withinAYear }),
    },
  },
  about: {
    maternity:
      "The national 98 days and 80 more. Calendar days: rest days and Holidays count.",
    paternity:
      "20 days, during the mother’s leave. Calendar days: rest days and Holidays count.",
    marriage:
      "15 days in all, the national 3 among them. Calendar days: rest days and Holidays count. Taken at the wedding, or within 12 months of registering if the employer agrees.",
  },
  sources: [
    {
      url: "https://www.fadada.com/article/Basics-017173",
      what: "Chongqing’s population and family planning regulations, art. 23: Fadada’s copy",
      kind: "statute",
      checked,
    },
    {
      url: "https://i.ifeng.com/c/8x23y42Xdo8",
      what: "A news site on the government’s notice: which days count",
      kind: "secondary",
      checked,
    },
    {
      url: "https://www.thepaper.cn/newsDetail_forward_15871466",
      what: "A news site’s table of every province, December 2021",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    withinBirthRules,
    "The notice on which days count, of 2016, couldn’t be opened. It was read of Marriage and Paternity leave in the press, and Maternity leave is taken to be the same.",
    childcareLeave,
  ],
  forEachWorker: [
    ...nationalExtras,
    "Has a child under 6, and an employer that agrees: the law gives each parent 5 to 10 days a year of childcare leave, or one of them leave until the child is 1 at 75% of basic pay. Add a Type for it to this Policy, or agree it apart.",
  ],
};
