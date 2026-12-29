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

/** What Jilin’s rules add to China’s. */
export const jilin: RegionTemplate = {
  country: "CN",
  region: "CN-JL",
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
      maternity: maternityLeave(180),
      paternity: paternityLeave(25, "days", 180),
      bereavement: "none",
      marriage: marriageLeave(15, "days"),
    },
  },
  about: {
    maternity:
      "180 days in all, the national 98 among them. Calendar days: rest days and Holidays count.",
    paternity: "25 Working days. Rest days and Holidays aren’t counted.",
    marriage:
      "15 Working days in all, the national 3 among them. Rest days and Holidays aren’t counted.",
  },
  sources: [
    {
      url: "https://www.fadada.com/article/Basics-017172",
      what: "Jilin’s population and family planning regulations, art. 42: Fadada’s copy",
      kind: "statute",
      checked,
    },
    {
      url: "https://xxgk.jl.gov.cn/zcbm/fgw_98077/xxgkmlqy/202202/t20220221_8398447.html",
      what: "The health commission’s guidance of 2022: the amounts, and which days count",
      kind: "official",
      checked,
    },
    {
      url: "https://xxgk.jl.gov.cn/zcbm/fgw_98077/xxgkmlqy/202401/t20240110_8862100.html",
      what: "The province on its Opinions of 2024: 180 and 25 days",
      kind: "official",
      checked,
    },
  ],
  cannotHold: [
    withinBirthRules,
    "The plan of 2021 that sets 180 and 25 days couldn’t be opened. The health commission quotes it.",
    "An employer may agree to up to a year of Maternity leave, the rest at 75% pay. That’s by agreement, so it isn’t here.",
    childcareLeave,
  ],
  forEachWorker: [...nationalExtras, giveChildcareLeave("20 Working days")],
};
