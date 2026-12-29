import { weeksForAChild } from "../region-settings.ts";
import type { RegionTemplate } from "../template.ts";
import { otherLeaveNotChecked } from "../us-state-leave.ts";

/** The day each source here was opened. */
const checked = "2026-12-28";

const statutes = "https://legis.la.gov/legis/Law.aspx";

/** What Louisiana's law adds to the USA's. */
export const louisiana: RegionTemplate = {
  country: "US",
  region: "US-LA",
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
      // Four months, 17 1/3 weeks, rounded up to whole weeks.
      maternity: weeksForAChild(18, 40),
      paternity: "none",
      bereavement: "none",
      marriage: "none",
    },
  },
  about: {
    maternity:
      "Up to four months while disabled by pregnancy, childbirth or a related illness, which is 17⅓ weeks, here 18. For a normal pregnancy and birth the law gives 6 weeks. The federal 12 weeks to bond, for those who have them, aren’t added: see below.",
  },
  sources: [
    {
      url: `${statutes}?d=83884`,
      what: "RS 23:342: 6 weeks for a normal pregnancy, and up to four months while disabled",
      kind: "statute",
      checked,
    },
    {
      url: `${statutes}?d=83883`,
      what: "RS 23:341: it’s from employers of more than 25",
      kind: "statute",
      checked,
    },
    {
      url: "https://nationalpartnership.org/wp-content/uploads/2023/02/paid-sick-days-statutes.pdf",
      what: "National Partnership for Women & Families, July 2026: no paid sick leave law in Louisiana",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    "The four months are only for as long as a Worker is disabled. Here everyone has the 18 weeks.",
    "This is from employers of more than 25. Here everyone has it.",
    "This replaces the federal 12 weeks for a child. For most, the 18 weeks hold the time they’re disabled and what’s left of the 12.",
    "Louisiana gives nothing else of the six Types to private employers’ Workers.",
    otherLeaveNotChecked,
  ],
  forEachWorker: [
    "Is disabled by pregnancy or childbirth for over 6 weeks, and has federal leave left to bond with the child: add it to the Arrival with an Adjustment.",
  ],
};
