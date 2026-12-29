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

/** What Liaoning’s rules add to China’s. */
export const liaoning: RegionTemplate = {
  country: "CN",
  region: "CN-LN",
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
      paternity: paternityLeave(20, "calendarDays", 158),
      bereavement: "none",
      marriage: marriageLeave(10, "days"),
    },
  },
  about: {
    maternity:
      "The national 98 days and 60 more. In calendar days. As set here, rest days count and Holidays don’t.",
    paternity:
      "20 calendar days: rest days and Holidays count, by one city’s answer.",
    marriage: "The national 3 days and 7 more, in Working days.",
  },
  sources: [
    {
      url: "https://www.fadada.com/article/Basics-017149",
      what: "Liaoning’s population and family planning regulations, art. 19: Fadada’s copy",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.shenyang.gov.cn/zmhd/szxx/xjhff/zx/202409/t20240918_4733477.html",
      what: "Shenyang on which days Paternity leave counts",
      kind: "official",
      checked,
    },
    {
      url: "https://rst.ln.gov.cn/eportal/ui?pageId=ab4555d39b8b4d06a3c48b4319b3801e&msgDataId=f12e2acd93614d0ea454040b5ee5840f",
      what: "The provincial labour department on Marriage leave: 10 days",
      kind: "official",
      checked,
    },
  ],
  cannotHold: [
    withinBirthRules,
    unitNotStated("Marriage leave"),
    maternityUnitNotStated,
    "That Paternity leave counts every day is the word of its capital, Shenyang, not the province’s.",
    childcareLeave,
  ],
  forEachWorker: [...nationalExtras, giveChildcareLeave("10 days")],
};
