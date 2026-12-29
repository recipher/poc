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

/** What Heilongjiang’s rules add to China’s. */
export const heilongjiang: RegionTemplate = {
  country: "CN",
  region: "CN-HL",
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
      maternity: maternityLeave(180, { dayCount: { days: "exceptHolidays" } }),
      paternity: paternityLeave(15, "days", 180),
      bereavement: "none",
      marriage: marriageLeave(15, "days", { withCheckUp: 25 }),
    },
  },
  about: {
    maternity:
      "180 days in all, the national 98 among them, in calendar days. As set here, rest days count and Holidays don’t.",
    paternity: "15 Working days. Rest days and Holidays aren’t counted.",
    marriage:
      "15 Working days in all, the national 3 among them, and 25 after a premarital medical check. Rest days and Holidays aren’t counted.",
  },
  sources: [
    {
      url: "https://www.fadada.com/article/Basics-017169",
      what: "Heilongjiang’s population and family planning regulations, art. 34 and the closing articles: Fadada’s copy",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.hljrd.gov.cn/content.html?id=56881",
      what: "Heilongjiang’s regulations on women workers, art. 11: the provincial People’s Congress",
      kind: "statute",
      checked,
    },
  ],
  cannotHold: [
    withinBirthRules,
    "The rules say Maternity leave isn’t in working days, but not whether Holidays put it back. Here they do, which never gives less.",
    childcareLeave,
  ],
  forEachWorker: [
    "Has a difficult birth or a caesarean: add 15 calendar days to their Maternity leave with an Adjustment.",
    nationalExtras[1],
    giveChildcareLeave("10 Working days"),
  ],
};
