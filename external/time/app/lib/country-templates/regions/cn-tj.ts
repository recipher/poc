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

/** What Tianjin’s rules add to China’s. */
export const tianjin: RegionTemplate = {
  country: "CN",
  region: "CN-TJ",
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
      paternity: paternityLeave(15, "calendarDays", 158),
      bereavement: "none",
      marriage: marriageLeave(10, "days"),
    },
  },
  about: {
    maternity:
      "The national 98 days and 60 more. Calendar days: rest days and Holidays count.",
    paternity: "15 calendar days: rest days and Holidays count.",
    marriage:
      "10 Working days in all, the national 3 among them. Rest days and Holidays aren’t counted.",
  },
  sources: [
    {
      url: "https://www.fadada.com/article/Basics-017146",
      what: "Tianjin’s population and family planning regulations, art. 18: Fadada’s copy",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.tj.gov.cn/zwgk/szfwj/tjsrmzfbgt/202205/t20220520_5886520.html",
      what: "The Measures of 2022, arts. 3, 5 and 10: which days count",
      kind: "official",
      checked,
    },
  ],
  cannotHold: [withinBirthRules, childcareLeave],
  forEachWorker: [
    ...nationalExtras,
    giveChildcareLeave("10 Working days for each child"),
  ],
};
