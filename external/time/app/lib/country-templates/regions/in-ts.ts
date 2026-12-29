import {
  casualLeave,
  earnedLeave,
  giveCasualLeave,
  givenAfter,
  nothingElse,
  replacesSickness,
  sickLeave,
} from "../indian-settings.ts";
import { leavesWithDays, yearsDaysCut } from "../region-settings.ts";
import type { RegionTemplate } from "../template.ts";

/** The day each source here was opened. */
const checked = "2026-12-29";

/** What Telangana’s law adds to India’s. */
export const telangana: RegionTemplate = {
  country: "IN",
  region: "IN-TS",
  version: 1,
  lawAsOf: "2027-01-01",
  grade: "workaround",
  setup: {
    leaveYear: null,
    holidays: null,
    timesheet: null,
    entries: {
      annual: earnedLeave(15, 60, { byDaysWorked: false }),
      sickness: sickLeave(12),
      maternity: "none",
      paternity: "none",
      bereavement: "none",
      marriage: "none",
    },
  },
  about: {
    annual:
      "15 days a year, as India’s own template has. The Act lets 60 build up in all. Here 60 carry over, not 30, and the year’s 15 come on top. 8 days may be cashed in.",
    sickness:
      "Up to 12 days for each 12 months’ service, on full pay, from the first year.",
  },
  sources: [
    {
      url: "https://www.lawrbit.com/wp-content/uploads/2020/08/telangana-shops-establishments-acts-and-rules.pdf",
      what: "Telangana Shops and Establishments Act 1988, ss.24, 25, 30 to 33, 73: Lawrbit’s copy of 2020",
      kind: "statute",
      checked,
    },
    {
      url: "https://ipass.telangana.gov.in/viewpdf.aspx?filepathnew=D%5CTS-iPASSFinal%5Cdocs%5CTSIPASSActs%5CG.O.Rt.No.383%20Dt%2023.09.2025.pdf",
      what: "The order of 23 September 2025 on up to 10 employees, which keeps the section on leave",
      kind: "official",
      checked,
    },
    {
      url: "https://www.foxmandal.in/wp-content/uploads/2024/06/Exemption-for-IT-Establishments.pdf",
      what: "The order of 7 June 2024 on IT firms: Fox Mandal’s copy",
      kind: "official",
      checked,
    },
  ],
  cannotHold: [
    givenAfter("240 days’ service in 12 months"),
    casualLeave(12),
    "The Act covers everyone in a shop or commercial establishment. One of up to 10 employees is let off most of it, but not its leave, nor are IT firms. It leaves out managers who control the business.",
    replacesSickness,
    yearsDaysCut("Sickness"),
    nothingElse,
  ],
  forEachWorker: [
    giveCasualLeave(12),
    leavesWithDays("Sickness"),
    "Has a vasectomy or tubectomy after 6 months’ service: the law gives up to 6 days once. Agree it apart.",
  ],
};
