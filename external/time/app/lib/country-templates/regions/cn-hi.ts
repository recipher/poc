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

/** What Hainan’s rules add to China’s. */
export const hainan: RegionTemplate = {
  country: "CN",
  region: "CN-HI",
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
      paternity: paternityLeave(15, "calendarDays", 190, {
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
      "The national 98 days and three months more, so 190 here, the longest that can be. Calendar days: rest days count, and Holidays don’t.",
    paternity: "15 days. Calendar days: rest days count, and Holidays don’t.",
    marriage:
      "The national 3 days and 10 more. Calendar days: rest days count, and Holidays don’t.",
  },
  sources: [
    {
      url: "https://www.fadada.com/article/Basics-017181",
      what: "Hainan’s population and family planning regulations, arts. 26 and 27: Fadada’s copy",
      kind: "statute",
      checked,
    },
    {
      url: "http://hainan.sina.cn/news/hnyw/2016-04-05/detail-ifxqxcnp8556453.d.html",
      what: "A news site on the official explanation of 2016: Holidays put all three back",
      kind: "secondary",
      checked,
    },
    {
      url: "https://www.sohu.com/a/999018007_121306403",
      what: "An article: Sanya says the same of Maternity leave",
      kind: "secondary",
      checked,
    },
    {
      url: "https://www.sohu.com/a/921417203_121123850",
      what: "An article that says the reverse, without a source",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    withinBirthRules,
    "The explanation of which days count is of 2016, before the present rules, which have the same amounts.",
    childcareLeave,
  ],
  forEachWorker: [...nationalExtras, giveChildcareLeave("10 days")],
};
