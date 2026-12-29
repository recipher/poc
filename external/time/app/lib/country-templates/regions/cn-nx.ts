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

/** What Ningxia’s rules add to China’s. */
export const ningxia: RegionTemplate = {
  country: "CN",
  region: "CN-NX",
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
      paternity: paternityLeave(25, "days", 158),
      bereavement: "none",
      marriage: marriageLeave(10, "days", { withCheckUp: 13 }),
    },
  },
  about: {
    maternity:
      "The national 98 days and 60 more. In calendar days. As set here, rest days count and Holidays don’t.",
    paternity: "25 Working days.",
    marriage:
      "10 Working days in all, the national 3 among them, and 13 after a premarital medical check.",
  },
  sources: [
    {
      url: "https://www.fadada.com/article/detail-13980",
      what: "Ningxia’s population and family planning regulations, art. 38: Fadada’s copy",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.nxzw.gov.cn/zwgk/zfxxgkml/hygq/202112/t20211201_3175920.html",
      what: "Zhongwei on the same article",
      kind: "official",
      checked,
    },
    {
      url: "https://fzggw.nx.gov.cn/zwgk/zwgkml/gzzd/201804/t20180426_1834940.html",
      what: "One agency’s rules for its own staff, which count every day",
      kind: "official",
      checked,
    },
    {
      url: "https://www.nx.chinanews.com.cn/sh/2025-11-28/doc-ihexkcmh4916330.shtml",
      what: "A news agency: Marriage leave in calendar days, with no authority given",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    withinBirthRules,
    unitNotStated("Paternity or Marriage leave"),
    maternityUnitNotStated,
    childcareLeave,
  ],
  forEachWorker: [...nationalExtras, giveChildcareLeave("10 days")],
};
