import {
  casualLeave,
  giveCasualLeave,
  nothingElse,
  replacesSickness,
  sickLeave,
} from "../indian-settings.ts";
import { leavesWithDays, yearsDaysCut } from "../region-settings.ts";
import type { RegionTemplate } from "../template.ts";

/** The day each source here was opened. */
const checked = "2026-12-29";

/** What Tamil Nadu’s law adds to India’s. */
export const tamilNadu: RegionTemplate = {
  country: "IN",
  region: "IN-TN",
  version: 1,
  lawAsOf: "2027-01-01",
  grade: "workaround",
  setup: {
    leaveYear: null,
    holidays: null,
    timesheet: null,
    entries: {
      annual: "none",
      sickness: sickLeave(12),
      maternity: "none",
      paternity: "none",
      bereavement: "none",
      marriage: "none",
    },
  },
  about: {
    sickness:
      "Up to 12 days for each 12 months’ service, on full pay, from the first year.",
  },
  sources: [
    {
      url: "https://prsindia.org/files/bills_acts/acts_states/tamil-nadu/1947/1947TN36.pdf",
      what: "Tamil Nadu Shops and Establishments Act 1947, ss.4, 25, 27, with amendments to Act 39 of 2025: PRS Legislative Research’s copy",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.stationeryprinting.tn.gov.in/extraordinary/2026/356_Ex_II_2_2026.pdf",
      what: "A notice of 24 August 2026 made under the Act, so it still applies",
      kind: "official",
      checked,
    },
  ],
  cannotHold: [
    casualLeave(12),
    "The Act covers shops, commercial establishments, restaurants, theatres and the like, of any size. It leaves out managers, travelling work, canvassers and caretakers.",
    replacesSickness,
    yearsDaysCut("Sickness"),
    "Its own annual leave is 12 days, less than India’s own template gives, so that’s left to the Country’s.",
    nothingElse,
  ],
  forEachWorker: [giveCasualLeave(12), leavesWithDays("Sickness")],
};
