import {
  nothingElse,
  replacesSickness,
  sickLeave,
  smallerEmployers,
} from "../indian-settings.ts";
import type { RegionTemplate } from "../template.ts";

const checked = "2026-12-29";

export const odisha: RegionTemplate = {
  country: "IN",
  region: "IN-OD",
  version: 2,
  lawAsOf: "2027-01-01",
  grade: "workaround",
  setup: {
    leaveYear: null,
    holidays: null,
    timesheet: null,
    entries: {
      annual: "none",
      sickness: sickLeave(15, {
        after: { length: 12, unit: "months", variant: "creditedAtEnd" },
        wholeLastYearFrom: "first",
      }),
      maternity: "none",
      paternity: "none",
      bereavement: "none",
      marriage: "none",
    },
  },
  about: {
    sickness:
      "Up to 15 days a year, after a year’s continuous employment, on full pay as we read it.",
  },
  sources: [
    {
      url: "https://prsindia.org/files/bills_acts/acts_states/odisha/1956/Act30of1956Odisha.pdf",
      what: "Odisha Shops and Commercial Establishments Act 1956, ss.1, 3, 14, 15, 24 to 26, with Acts of 2018 and 2026: PRS Legislative Research’s copy",
      kind: "statute",
      checked,
    },
  ],
  cannotHold: [
    smallerEmployers,
    "The Act covers establishments of 20 or more employees. It leaves out managers and confidential staff, government offices, the Reserve Bank, family businesses, care homes and work that’s by its nature intermittent.",
    replacesSickness,
    "The Act’s annual leave is a day for every 20 worked with 30 to carry over, as India’s own template gives, so that’s left to the Country’s.",
    "The Rules, which may set conditions on sick leave, couldn’t be opened.",
    "The Act gives no casual leave.",
    nothingElse,
  ],
  forEachWorker: [],
};
