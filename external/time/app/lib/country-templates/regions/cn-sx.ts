import {
  childcareLeave,
  giveChildcareLeave,
  marriageLeave,
  maternityLeave,
  maternityUnitNotStated,
  nationalExtras,
  paternityLeave,
  unitNotStated,
  withinBirthRules,
} from "../chinese-settings.ts";
import type { RegionTemplate } from "../template.ts";

/** The day each source here was opened. */
const checked = "2026-12-29";

/** What Shanxi’s rules add to China’s. */
export const shanxi: RegionTemplate = {
  country: "CN",
  region: "CN-SX",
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
      paternity: paternityLeave(15, "days", 158),
      bereavement: "none",
      marriage: marriageLeave(30, "calendarDays"),
    },
  },
  about: {
    maternity:
      "The national 98 days and 60 more. In calendar days. As set here, rest days count and Holidays don’t.",
    paternity: "15 Working days.",
    marriage:
      "30 calendar days in all, the national 3 among them: rest days and Holidays count, by a government helpline’s answer.",
  },
  sources: [
    {
      url: "https://news.sina.cn/gn/2021-10-29/detail-iktzscyy2520454.d.html?vt=4",
      what: "Shanxi’s population and family planning regulations, art. 25: Sina’s copy",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.cls.cn/detail/1865427",
      what: "A news agency quoting the health commission, November 2024: the same amounts",
      kind: "secondary",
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
    unitNotStated("Paternity leave"),
    maternityUnitNotStated,
    childcareLeave,
  ],
  forEachWorker: [...nationalExtras, giveChildcareLeave("15 days")],
};
