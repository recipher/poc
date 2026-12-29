import { weeksForABirth } from "../pakistani-settings.ts";
import type { RegionTemplate } from "../template.ts";

/** The day each source here was opened. */
const checked = "2026-12-29";

/** What Sindh’s law adds to Pakistan’s. */
export const sindh: RegionTemplate = {
  country: "PK",
  region: "PK-SD",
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
      maternity: weeksForABirth(16),
      paternity: "none",
      bereavement: "none",
      marriage: "none",
    },
  },
  about: {
    maternity:
      "16 weeks on full pay, 4 before the birth and 12 after, for every employer.",
  },
  sources: [
    {
      url: "https://clr.org.pk/Labour-Laws/Sindh/Sindh%20Maternity%20Benefits%20Act,%202018.pdf",
      what: "Sindh Maternity Benefits Act 2018, ss.3 to 7, 14: the Centre for Labour Research’s copy",
      kind: "statute",
      checked,
    },
    {
      url: "https://clr.org.pk/Labour-Laws/Sindh/Sindh%20Factories%20Act%202015.pdf",
      what: "Sindh Factories Act 2015, ss.72 to 79: annual, casual and sick leave",
      kind: "statute",
      checked,
    },
    {
      url: "https://clr.org.pk/Labour-Laws/Sindh/Sindh%20Shops%20and%20Commercial%20Estalishment%20Act%202015.pdf",
      what: "Sindh Shops and Commercial Establishment Act 2015, ss.14 to 18: the same",
      kind: "statute",
      checked,
    },
    {
      url: "https://dglabour.gos.pk/laws-policies/",
      what: "The Labour Directorate’s list of the laws in force",
      kind: "official",
      checked,
    },
  ],
  cannotHold: [
    "The 16 weeks are for a woman with a year’s service. One with less has 12, after four months, by the older law as we read it. Here everyone has 16.",
    "Factories owe 16 days of sick leave a year, on full pay here. That’s double what Pakistan’s own template gives everyone, and it says how to add the rest.",
    "The notice that started the Factories Act wasn’t found. It has been amended four times since and is listed as in force.",
    "The rest of Pakistan’s own template still holds here, with what it asks for each Worker.",
  ],
  forEachWorker: [
    "Has a stillbirth, or complications: the law gives up to 4 weeks more, so add them to their Maternity leave with an Adjustment.",
  ],
};
