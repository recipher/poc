import type { RegionTemplate } from "../template.ts";

/** The day each source here was opened. */
const checked = "2026-12-29";

/** What the federal Act of 2023 adds to Pakistan’s, for those in Islamabad it covers. */
export const islamabad: RegionTemplate = {
  country: "PK",
  region: "PK-IS",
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
      maternity: {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "arrival",
          unit: "calendarDays",
          allowance: 180,
          allowanceForSeveral: null,
          window: {
            opensWeeksBefore: 26,
            closes: { count: 26, unit: "weeks" },
          },
          mostBlocks: null,
        },
      },
      paternity: {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "arrival",
          unit: "calendarDays",
          allowance: 30,
          allowanceForSeveral: null,
          window: { opensWeeksBefore: 4, closes: { count: 13, unit: "weeks" } },
          mostBlocks: null,
        },
      },
      bereavement: "none",
      marriage: "none",
    },
  },
  about: {
    maternity:
      "180 calendar days on full pay for a first birth, 120 for a second and 90 for a third, by the federal Act of 2023.",
    paternity:
      "30 calendar days on full pay, at most three times, by the same Act. It gives no dates for them, so the Window here is a wide one.",
  },
  sources: [
    {
      url: "https://na.gov.pk/uploads/documents/64b10b71ea5b7_929.pdf",
      what: "Maternity and Paternity Leave Act 2023, ss.1 to 4",
      kind: "statute",
      checked,
    },
    {
      url: "https://senate.gov.pk/uploads/documents/1542173465_187.pdf",
      what: "The Bill of 2018, which covered Islamabad and every private organisation",
      kind: "official",
      checked,
    },
    {
      url: "https://ictadministration.gov.pk/labour-department/",
      what: "Islamabad’s Labour Department: the laws it enforces",
      kind: "official",
      checked,
    },
    {
      url: "https://leappakistan.com/the-maternity-and-paternity-leave-act-2023/",
      what: "A guide that reads the Act as covering Islamabad",
      kind: "secondary",
      checked,
    },
    {
      url: "https://www.teamed.global/country-hiring-guides/pakistan/compliance-and-day-one-rights",
      what: "A guide that says private employers there still owe 12 weeks",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    "The Act gives 180 days for a first birth, 120 for a second and 90 for a third. Time gives 180 each time.",
    "The Act covers establishments, public or private, “under administrative control of the Federal Government”, wherever they are. Its Bill named Islamabad and every private organisation, and the Act names neither, so an ordinary private employer there isn’t plainly covered. Guides disagree and no ruling was found. An employer it doesn’t cover owes only what Pakistan’s own template gives.",
    "The rest of Pakistan’s own template still holds here, with what it asks for each Worker.",
  ],
  forEachWorker: [
    "Has already had this leave for three births: the Act gives it no more than three times. Agree what they have.",
  ],
};
