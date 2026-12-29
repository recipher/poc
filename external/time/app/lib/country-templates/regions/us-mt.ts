import type { CountryTemplate } from "../template.ts";
import { otherLeaveNotChecked, uncountedLeave } from "../us-state-leave.ts";

/** The day each source here was opened. */
const checked = "2026-12-28";

/** What Montana's law adds to the USA's. */
export const montana: CountryTemplate = {
  country: "US",
  region: "US-MT",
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
      // A reasonable leave, with no figure to count against.
      maternity: uncountedLeave,
      paternity: "none",
      bereavement: "none",
      marriage: "none",
    },
  },
  about: {
    maternity:
      "A reasonable leave for pregnancy. The law gives no figure, so it isn’t counted here. It must be on terms as good as the employer’s leave for any other medical reason. Agree to as long as they’re unable to work, and then to the federal 12 weeks to bond if they have them.",
  },
  sources: [
    {
      url: "https://mca.legmt.gov/bills/mca/title_0490/chapter_0020/part_0030/section_0100/0490-0020-0030-0100.html",
      what: "MCA 49-2-310: a reasonable leave of absence for pregnancy",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.law.cornell.edu/regulations/montana/ARM-24-9-1203",
      what: "ARM 24.9.1203: what’s reasonable",
      kind: "statute",
      checked: "2026-12-29",
    },
    {
      url: "https://nationalpartnership.org/wp-content/uploads/2023/02/paid-sick-days-statutes.pdf",
      what: "National Partnership for Women & Families, July 2026: no paid sick leave law in Montana",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    "Maternity leave isn’t counted, so Time doesn’t show how much is left or refuse any.",
    "Montana gives nothing else of the six Types to private employers’ Workers.",
    otherLeaveNotChecked,
  ],
  forEachWorker: [],
};
