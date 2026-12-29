import {
  everywhere,
  federallyRegulated,
  vacation,
} from "../provincial-settings.ts";
import {
  weeksForAChild,
  vacationCut,
  leavesWithVacation,
} from "../region-settings.ts";
import type { RegionTemplate } from "../template.ts";

/** The day each source here was opened. */
const checked = "2026-12-29";

/** What Nunavut's law gives. */
export const nunavut: RegionTemplate = {
  country: "CA",
  region: "CA-NU",
  version: 1,
  lawAsOf: "2027-01-01",
  grade: "fits",
  setup: {
    leaveYear: null,
    holidays: null,
    timesheet: null,
    entries: {
      // 3 weeks for each year after the first five, so first after the sixth.
      annual: vacation(10, [{ months: 72, allowance: 15 }]),
      // The law gives neither sick nor bereavement leave. Each is recorded
      // without an amount, as leaving it out would give the federal days.
      sickness: {
        approval: false,
        backdating: "unlimited",
        counting: { per: "none", unit: "days" },
      },
      // 17 weeks of pregnancy leave and 37 of parental leave, but at most 52
      // together.
      maternity: weeksForAChild(52, 17, { count: 1, unit: "years" }),
      paternity: weeksForAChild(37, 0, { count: 1, unit: "years" }),
      bereavement: {
        approval: true,
        backdating: "unlimited",
        counting: { per: "none", unit: "days" },
      },
      marriage: "none",
    },
  },
  about: {
    annual:
      "2 weeks after each of the first five years and 3 after each one from the sixth, begun within 10 months.",
    sickness:
      "The law gives no sick leave. Here it’s recorded, with no limit, rather than left with the federal 10 days.",
    maternity:
      "17 weeks of pregnancy leave, from 17 weeks before the due date, then parental leave straight after, 52 together. Unpaid.",
    paternity:
      "Parental leave for any other parent, adopters too: 37 weeks, within a year of the birth or the child’s coming home. Unpaid.",
    bereavement:
      "The law gives no bereavement leave. Here an Approver decides each, with no set amount, rather than leave it with the federal 10 days.",
  },
  sources: [
    {
      url: "https://www.nunavutlegislation.ca/en/file-download/download/public/7190",
      what: "Labour Standards Act, consolidated to 13 June 2022: sections 15 to 20 and 31 to 39",
      kind: "statute",
      checked,
    },
    {
      url: "https://vacationtracker.io/leave-laws/canada/nunavut/",
      what: "A vendor on Nunavut’s leave: no sick or bereavement leave",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    ...everywhere,
    vacationCut,
    "The Act was read as of 13 June 2022. No later change to leave was found.",
    "Pregnancy and parental leave are for those employed as long as the regulations say. Here everyone has them.",
    "Leave to care for a dying relative, after family abuse and in a public emergency isn’t in this Policy.",
  ],
  forEachWorker: [
    federallyRegulated("Nunavut"),
    leavesWithVacation,
    "Worked for you before, within the last 10 years: those years count towards the 3 weeks, so give them a Service date that includes them.",
  ],
};
