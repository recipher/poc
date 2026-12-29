import type { RegionTemplate } from "../template.ts";
import {
  cutForLeavers,
  givenAtOnce,
  hoursEachYear,
  leaving,
  otherLeaveNotChecked,
  replacesMedicalLeave,
  needsMedicalLeave,
} from "../us-state-leave.ts";

/** The day each source here was opened. */
const checked = "2026-12-28";

const statutes =
  "https://mgaleg.maryland.gov/mgawebsite/Laws/StatuteText?article=gle&enactments=false";

/** What Maryland's law adds to the USA's. */
export const maryland: RegionTemplate = {
  country: "US",
  region: "US-MD",
  version: 2,
  lawAsOf: "2027-01-01",
  grade: "workaround",
  setup: {
    leaveYear: null,
    holidays: null,
    timesheet: null,
    entries: {
      annual: "none",
      sickness: hoursEachYear(40, { wait: 106 }),
      maternity: "none",
      paternity: "none",
      bereavement: "none",
      marriage: "none",
    },
  },
  about: {
    sickness:
      "Paid sick and safe leave, for their own health or their family’s: an hour for every 30 worked, up to 40 a year, to use after 106 days. A Worker may also use any paid leave they’ve earned for a death in the family.",
  },
  sources: [
    {
      url: `${statutes}&section=3-1303`,
      what: "Labor and Employment 3-1303: whom sick and safe leave doesn’t cover",
      kind: "statute",
      checked: "2026-12-29",
    },
    {
      url: `${statutes}&section=3-1304`,
      what: "Labor and Employment 3-1304: 40 hours a year, 106 days, giving it at once, and unpaid under 15 employees",
      kind: "statute",
      checked,
    },
    {
      url: `${statutes}&section=3-1305`,
      what: "Labor and Employment 3-1305: what it’s for",
      kind: "statute",
      checked,
    },
    {
      url: `${statutes}&section=3-802`,
      what: "Labor and Employment 3-802: earned paid leave may be used for a death in the family",
      kind: "statute",
      checked,
    },
    {
      url: `${statutes}&section=3-1202`,
      what: "Labor and Employment 3-1202: 6 weeks of parental leave",
      kind: "statute",
      checked,
    },
    {
      url: `${statutes}&section=8.3-701`,
      what: "Labor and Employment 8.3-701: when paid family and medical leave begins",
      kind: "statute",
      checked,
    },
    {
      url: "https://nationalpartnership.org/wp-content/uploads/2023/02/paid-sick-days-statutes.pdf",
      what: "National Partnership for Women & Families, July 2026: Montgomery County’s own sick leave law",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    givenAtOnce,
    "Montgomery County requires more sick leave than the state. An Account Policy for Maryland is the place for it.",
    "From employers of 14 or fewer this leave is unpaid. Someone who usually works under 12 hours a week has none by law. Here everyone has it.",
    replacesMedicalLeave,
    "Parental leave of 6 weeks, from employers of 15 to 49, is within the federal 12, so Maternity and Paternity leave are left to the Country Policy. If that gives none, set 6 weeks here.",
    "Paid family and medical leave, of 12 weeks or more, is enacted for later: its benefits begin by 3 January 2028. Change this Policy then.",
    "Maryland gives no Bereavement leave of its own.",
    cutForLeavers(),
    otherLeaveNotChecked,
  ],
  forEachWorker: [needsMedicalLeave(), leaving(40)],
};
