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

/** What Shaanxi’s rules add to China’s. */
export const shaanxi: RegionTemplate = {
  country: "CN",
  region: "CN-SN",
  version: 1,
  lawAsOf: "2027-01-01",
  grade: "workaround",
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
      marriage: marriageLeave(3, "days", { withCheckUp: 13 }),
    },
  },
  about: {
    maternity:
      "The national 98 days and 60 more. Calendar days: rest days and Holidays count.",
    paternity: "15 Working days. Rest days and Holidays aren’t counted.",
    marriage:
      "The national 3 days, and 13 after a premarital medical check, in Working days. Rest days and Holidays aren’t counted.",
  },
  sources: [
    {
      url: "https://www.fadada.com/article/Basics-017176",
      what: "Shaanxi’s population and family planning regulations, art. 45: Fadada’s copy",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.ylq.gov.cn/zmhd/zxts/2049328926590599170.html",
      what: "Yangling district, quoting the guidance on which days count",
      kind: "official",
      checked,
    },
  ],
  cannotHold: [
    "The province gives more for a third child, after a pre-pregnancy check-up, and to a father who lives apart. A Policy can’t tell these births apart, so they’re for each Worker, below.",
    withinBirthRules,
    "The province’s own guidance couldn’t be opened. A district quotes it.",
    childcareLeave,
  ],
  forEachWorker: [
    ...nationalExtras,
    "Had a pre-pregnancy check-up: add 10 calendar days to their Maternity leave with an Adjustment.",
    "Has a third child: add 15 calendar days to their Maternity leave, or 10 Working days to their Paternity leave, with an Adjustment.",
    "Lives apart from the mother: add 5 Working days to their Paternity leave with an Adjustment.",
    giveChildcareLeave("10 Working days"),
  ],
};
