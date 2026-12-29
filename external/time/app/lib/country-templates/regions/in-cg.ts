import {
  casualLeave,
  earnedByDaysWorked,
  earnedLeave,
  giveCasualLeave,
  nothingElse,
  smallerEmployers,
} from "../indian-settings.ts";
import type { RegionTemplate } from "../template.ts";

/** The day each source here was opened. */
const checked = "2026-12-29";

/** What Chhattisgarh’s law adds to India’s. */
export const chhattisgarh: RegionTemplate = {
  country: "IN",
  region: "IN-CG",
  version: 1,
  lawAsOf: "2027-01-01",
  grade: "workaround",
  setup: {
    leaveYear: null,
    holidays: null,
    timesheet: null,
    entries: {
      annual: earnedLeave(15, 45, { byDaysWorked: true }),
      sickness: "none",
      maternity: "none",
      paternity: "none",
      bereavement: "none",
      marriage: "none",
    },
  },
  about: {
    annual:
      "A day for every 20 worked, as India’s own template has, but up to 45 carry over, not 30. The Act asks for 240 days’ work in a calendar year, and gives the leave in the next. Holidays in it aren’t charged.",
  },
  sources: [
    {
      url: "https://www.legitquest.com/act/the-chhattisgarh-shops-and-establishments-regulation-of-employment-and-conditions-of-service-act-2017/10957",
      what: "Chhattisgarh Shops and Establishments Act 2017, ss.1 to 3, 8, 11: Legitquest’s copy",
      kind: "statute",
      checked,
    },
    {
      url: "https://simpliance.in/download/file/dXBsb2Fkcy9nb3Z0bm90aWZpY2F0aW9uL05vdGlmaWNhdGlvbiBvZiB0aGUgQ2hoYXR0aXNnYXJoIFNob3BzIGFuZCBFc3RhYmxpc2htZW50cyAoUmVndWxhdGlvbiBvZiBFbXBsb3ltZW50IGFuZCBDb25kaXRpb25zIG9mIFNlcnZpY2UpIChBbWVuZG1lbnQpIEFjdCwgMjAyNS5wZGY=",
      what: "Act 11 of 2026, which raises 10 workers to 20: Simpliance’s copy of the gazette",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.greythr.com/notifications/chhattisgarh-shops-and-establishments-regulation-of-employment-and-conditions-of/",
      what: "An HR firm: the Act in force from 13 February 2025",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    earnedByDaysWorked(20, 15),
    casualLeave(8),
    "The Act covers establishments of 20 or more workers since 8 July 2026, IT firms among them. It leaves out managers, supervisors and confidential staff, care homes and work that’s by its nature intermittent.",
    smallerEmployers,
    "The section’s heading speaks of sick leave, but the Act gives none.",
    "The notice that started the Act couldn’t be opened, so its date is from commentary.",
    nothingElse,
  ],
  forEachWorker: [giveCasualLeave(8, ", credited each quarter")],
};
