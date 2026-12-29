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

/** What Hubei’s rules add to China’s. */
export const hubei: RegionTemplate = {
  country: "CN",
  region: "CN-HB",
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
      paternity: paternityLeave(15, "days", 158),
      bereavement: "none",
      marriage: marriageLeave(15, "days"),
    },
  },
  about: {
    maternity:
      "The national 98 days and 60 more. Calendar days: rest days and Holidays count.",
    paternity: "15 Working days. Rest days and Holidays aren’t counted.",
    marriage:
      "15 Working days in all, the national 3 among them, for those who registered from 25 June 2025. Rest days and Holidays aren’t counted.",
  },
  sources: [
    {
      url: "https://www.fadada.com/article/Basics-017152",
      what: "Hubei’s population and family planning regulations, art. 31: Fadada’s copy",
      kind: "statute",
      checked,
    },
    {
      url: "https://thepaper.cn/newsDetail_forward_31176543",
      what: "The government’s measures of 2025, point 19: a news site’s copy",
      kind: "official",
      checked,
    },
    {
      url: "https://news.hubeidaily.net/pc/c_5075434.html",
      what: "The provincial newspaper on which days count",
      kind: "secondary",
      checked,
    },
    {
      url: "https://www.sohu.com/a/928382560_121117453",
      what: "An article with the answers of Wuhan’s health commission",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    withinBirthRules,
    "The province’s own answers on which days count couldn’t be opened. Newspapers quote them.",
    childcareLeave,
  ],
  forEachWorker: [...nationalExtras, giveChildcareLeave("10 Working days")],
};
