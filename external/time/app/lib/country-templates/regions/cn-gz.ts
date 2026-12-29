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

/** What Guizhou’s rules add to China’s. */
export const guizhou: RegionTemplate = {
  country: "CN",
  region: "CN-GZ",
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
      marriage: marriageLeave(13, "days"),
    },
  },
  about: {
    maternity:
      "The national 98 days and 60 more. In calendar days. As set here, rest days count and Holidays don’t.",
    paternity: "15 Working days.",
    marriage: "The national 3 days and 10 more, in Working days.",
  },
  sources: [
    {
      url: "https://www.gov.cn/zhengce/2022-01/17/content_5716883.htm",
      what: "Guizhou’s order on women workers, art. 8: the central government’s copy",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.fadada.com/article/Basics-017154",
      what: "Guizhou’s population and family planning regulations, art. 33: Fadada’s copy",
      kind: "statute",
      checked,
    },
    {
      url: "https://m.66law.cn/laws/308330.aspx",
      what: "A law site that says every day counts, without a source",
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
  forEachWorker: [
    "Has a difficult birth or a caesarean: add 15 calendar days to their Maternity leave with an Adjustment.",
    nationalExtras[1],
    giveChildcareLeave("10 days"),
  ],
};
