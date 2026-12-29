import {
  casualLeave,
  earnedByDaysWorked,
  earnedLeave,
  giveCasualLeave,
  nothingElse,
  replacesSickness,
  sickLeave,
  smallerEmployers,
} from "../indian-settings.ts";
import { leavesWithDays, yearsDaysCut } from "../region-settings.ts";
import type { RegionTemplate } from "../template.ts";

/** The day each source here was opened. */
const checked = "2026-12-29";

/** What Dadra and Nagar Haveli and Daman and Diu’s law adds to India’s. */
export const dadraAndNagarHaveliAndDamanAndDiu: RegionTemplate = {
  country: "IN",
  region: "IN-DH",
  version: 1,
  lawAsOf: "2027-01-01",
  grade: "workaround",
  setup: {
    leaveYear: null,
    holidays: null,
    timesheet: null,
    entries: {
      annual: earnedLeave(15, 63, { byDaysWorked: true }),
      sickness: sickLeave(7),
      maternity: "none",
      paternity: "none",
      bereavement: "none",
      marriage: "none",
    },
  },
  about: {
    annual:
      "A day for every 20 worked, as India’s own template has, but up to 63 carry over, not 30. A form in the local Rules says 45, but a form can’t change the Act. The Act asks for 240 days’ work in a calendar year, and gives the leave in the next. Holidays in it aren’t charged.",
    sickness:
      "7 days a calendar year on full pay, whole at its start and lost at its end.",
  },
  sources: [
    {
      url: "https://nlcbharat.org/wp-content/uploads/2024/04/5-The-Gujarat-Shops-and-Establishments-Regulation-of-Employment-and-Conditions-of-Service-Act-2019.pdf",
      what: "Gujarat Shops and Establishments Act 2019, s.18: NLC Bharat’s copy of the gazette",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.legitquest.com/act/dadra-and-nagar-haveli-and-daman-and-diu-adaptation-of-state-law-third-order-2022/AF81",
      what: "The Order of 2022 that adapts it here: Legitquest’s copy",
      kind: "statute",
      checked,
    },
    {
      url: "https://cdnbbsr.s3waas.gov.in/s371e09b16e21f7b6919bbfc43f6a5b2f0/uploads/2025/07/202507091623008754.pdf",
      what: "The local Rules of 2025, rules 2, 17, 18 and Form O",
      kind: "statute",
      checked,
    },
    {
      url: "https://egazette.gov.in/WriteReadData/2025/267840.pdf",
      what: "Regulation 14 of 2025: 20 workers, from a date to be announced",
      kind: "statute",
      checked,
    },
    {
      url: "https://teamleaseregtech.com/updates/article/62503/dadra-and-nagar-haveli-and-daman-and-diu-amendment-of-provisions-regul/",
      what: "A compliance firm on Regulation 23 of 2026",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    earnedByDaysWorked(20, 15),
    casualLeave(7),
    "The Act, Gujarat’s of 2019 as adapted here, covers establishments of 10 or more workers. Two Regulations would make that 20 for some or all of it, from dates to be announced, and no announcement was found. It leaves out managers and supervisors, by who counts as a worker, government offices, factories and work that’s by its nature intermittent.",
    smallerEmployers,
    replacesSickness,
    yearsDaysCut("Sickness"),
    "The text of Regulation 23 of 2026 couldn’t be opened, nor the administration’s own notice of the adapted Act.",
    nothingElse,
  ],
  forEachWorker: [giveCasualLeave(7), leavesWithDays("Sickness")],
};
