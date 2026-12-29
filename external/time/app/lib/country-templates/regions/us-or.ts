import type { CountryTemplate } from "../template.ts";
import {
  cutForLeavers,
  givenAtOnce,
  hoursEachYear,
  leaving,
  otherLeaveNotChecked,
  replacesMedicalLeave,
  secondYear,
  seriouslyIll,
  weeksEachArrival,
} from "../us-state-leave.ts";

/** The day each source here was opened. */
const checked = "2026-12-28";

const archive = "https://web.archive.org/web";
const statutes = "https://www.oregonlegislature.gov/bills_laws/ors";

/** What Oregon's law adds to the USA's. */
export const oregon: CountryTemplate = {
  country: "US",
  region: "US-OR",
  version: 1,
  lawAsOf: "2027-01-01",
  grade: "workaround",
  setup: {
    leaveYear: null,
    holidays: null,
    timesheet: null,
    entries: {
      annual: "none",
      // The 91st day itself is the first to take it.
      sickness: hoursEachYear(40, { wait: 90 }),
      // 12 weeks while disabled by pregnancy, and 14 of paid leave.
      maternity: weeksEachArrival(26, 40),
      paternity: weeksEachArrival(12, 12),
      // 60 days to finish it, rounded up to whole weeks.
      bereavement: {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "occasion",
          unit: "weeks",
          proRate: false,
          gives: {
            cases: [
              {
                name: "Death of a family member",
                allowance: 2,
                deadline: { by: "finish", count: 9, unit: "weeks" },
                mostBlocks: null,
              },
            ],
          },
        },
      },
      marriage: "none",
    },
  },
  about: {
    sickness:
      "Sick time, for their own health or their family’s: an hour for every 30 worked, up to 40 a year. A joiner may use it from their 91st day.",
    maternity:
      "12 weeks while disabled by pregnancy or childbirth. Besides them, the state’s insurance pays for 12 weeks a year for illness and the child together, and 2 more for pregnancy.",
    paternity:
      "Paid by the state’s insurance: 12 weeks to bond with a child, by birth, adoption or fostering.",
    bereavement:
      "Unpaid. Two weeks for each death in the family, to grieve, attend a funeral or make arrangements, four a year at most.",
  },
  sources: [
    {
      url: `${archive}/20261209021617/${statutes}/ors653.html`,
      what: "ORS 653.606 and 653.616, in an archive’s copy of December 2026: 40 hours a year, the 91st day, and what it’s for",
      kind: "statute",
      checked,
    },
    {
      url: `${archive}/20261208235758/${statutes}/ors659A.html`,
      what: "ORS 659A.159 and 659A.162, in an archive’s copy of December 2026: bereavement leave, and 12 weeks for pregnancy disability",
      kind: "statute",
      checked,
    },
    {
      url: `${archive}/20261222033536/${statutes}/ors657B.html`,
      what: "ORS 657B.020, in an archive’s copy of December 2026: 12 weeks of paid leave a year, and 2 more for pregnancy",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.everycrsreport.com/files/2026-09-30_R44835_c6631a7e579eb92974eef0e856079b3f57f22df5.html",
      what: "Congressional Research Service, September 2026: the Oregon Family Leave Act’s weeks",
      kind: "official",
      checked,
    },
  ],
  cannotHold: [
    "The legislature’s own site couldn’t be opened, so the law was read from an archive’s copies.",
    "From employers of fewer than 10, or 6 in Portland, sick time is unpaid.",
    givenAtOnce,
    replacesMedicalLeave,
    "The weeks are one amount a year for illness, a child and family care together. Here Maternity and Paternity leave have their own.",
    "Bereavement leave is at most four weeks a year, and comes from the same 12 as care of a sick child. Time limits neither.",
    "The 60 days to finish bereavement leave run from hearing of the death. Time counts from its date, and in weeks, so they’re 63.",
    "Bereavement and pregnancy disability leave are from employers of 25 or more, after 180 days’ service. Paid leave keeps the job after 90 days. Here everyone has them from the first day.",
    cutForLeavers(),
    otherLeaveNotChecked,
  ],
  forEachWorker: [
    "Hears of a death late: agree to days after the date Time shows.",
    seriouslyIll(12, "state or federal medical leave"),
    leaving(40),
    secondYear,
  ],
};
