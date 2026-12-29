import {
  daysAYear,
  everywhere,
  federallyRegulated,
  vacation,
  vacationCut,
  leavesWithVacation,
} from "../provincial-settings.ts";
import {
  weeksForAChild,
  yearsDaysCut,
  leavesWithDays,
} from "../region-settings.ts";
import type { RegionTemplate } from "../template.ts";

/** The day each source here was opened. */
const checked = "2026-12-29";

/** What Yukon's law gives. */
export const yukon: RegionTemplate = {
  country: "CA",
  region: "CA-YT",
  version: 2,
  lawAsOf: "2027-01-01",
  grade: "workaround",
  setup: {
    leaveYear: null,
    holidays: null,
    timesheet: null,
    entries: {
      annual: vacation(10, []),
      // A day for each month employed less those taken, 12 at most. Earned
      // monthly, a new Leave year would start again from none, or go over 12
      // with what's carried.
      sickness: daysAYear(12, "none"),
      // 17 weeks of maternity leave, which the law gives no first day for,
      // and 63 of parental leave.
      maternity: weeksForAChild(80, 40, { count: 78, unit: "weeks" }),
      paternity: weeksForAChild(63, 0, { count: 78, unit: "weeks" }),
      bereavement: {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "occasion",
          unit: "weeks",
          proRate: false,
          gives: { allowance: 1, deadline: null, mostBlocks: 1 },
        },
      },
      marriage: "none",
    },
  },
  about: {
    annual:
      "2 weeks after each year, begun within 10 months. It never grows with service.",
    sickness:
      "Unpaid. The law has a Worker earn a day for each month employed, less those they take, up to 12. Here all 12 come at once each Leave year, so nobody has fewer, though a joiner may take them before they’re earned.",
    maternity:
      "17 weeks of maternity leave, then parental leave of 63, over within 78 weeks of the birth. Unpaid. The law gives maternity leave no first day.",
    paternity:
      "Parental leave for any other parent, adopters too: 63 weeks, over within 78 weeks of the birth or adoption. Unpaid.",
    bereavement:
      "A week, unpaid, for a death in the family where the funeral is in that week, or for whoever a First Nation family names to organise a funeral potlatch.",
  },
  sources: [
    {
      url: "https://webarchiveweb.wayback.bac-lac.canada.ca/web/20210609011406/http://www.gov.yk.ca/legislation/acts/emst_c.pdf",
      what: "Employment Standards Act, as amended to 2019, from an archive of June 2021: sections 21 to 24, 36 to 39, 59 and 60",
      kind: "statute",
      checked,
    },
    {
      url: "https://vacationtracker.io/leave-laws/canada/yukon/",
      what: "A vendor on Yukon’s leave in 2026: the same amounts",
      kind: "secondary",
      checked,
    },
    {
      url: "https://workplace.ca/laws/laws.php?prov=YT",
      what: "A second summary of the same leave",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    "The law has a Worker earn a day of Sickness for each month employed, less those they take, up to 12, which Time can’t count. Here all 12 come at once each Leave year, so nobody has fewer.",
    ...everywhere,
    vacationCut,
    yearsDaysCut("Sickness"),
    "The Act as it stands and the government’s pages couldn’t be opened. It was read as of 2021, and two later summaries give the same amounts.",
    "Yukon paid employers back for up to 40 hours of sick leave until 31 March 2026. Whether that went on wasn’t found.",
    "Two parents share up to 71 weeks of parental leave. Here each has 63.",
    "Maternity and parental leave are for those employed 12 months. Here everyone has them.",
    "No long leave for the Worker’s own illness was found. The Act’s leave to care for a relative or after a child’s death through crime isn’t in this Policy.",
  ],
  forEachWorker: [
    federallyRegulated("Yukon"),
    leavesWithVacation,
    leavesWithDays("Sickness"),
  ],
};
