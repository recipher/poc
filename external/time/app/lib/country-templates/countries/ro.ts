import { cutForPartTimers } from "../part-timers.ts";
import type { CountryTemplate } from "../template.ts";

const checked = "2026-12-28";

export const romania: CountryTemplate = {
  country: "RO",
  version: 2,
  lawAsOf: "2027-01-01",
  grade: "fits",
  setup: {
    leaveYear: { day: 1, month: 1 },
    holidays: { kind: "fixed" },
    timesheet: null,
    entries: {
      annual: {
        approval: true,
        backdating: "none",
        counting: {
          per: "leaveYear",
          unit: "days",
          allowance: 20,
          proRate: true,
          wholeFirstYear: false,
          accrual: "upfront",
          waitingPeriod: "none",
          carryOver: {
            tiers: [{ cap: "unlimited", expiryMonths: 18 }],
            deficitCarries: false,
            protectedBy: [],
          },
          schedulingRules: [
            {
              kind: "requirement",
              id: "ten-days",
              length: { amount: 10, unit: "days" },
            },
          ],
        },
      },
      sickness: {
        approval: false,
        backdating: "unlimited",
        counting: { per: "none", unit: "days" },
      },
      maternity: {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "arrival",
          unit: "calendarDays",
          allowance: 126,
          allowanceForSeveral: null,
          window: { opensWeeksBefore: 9, closes: { count: 18, unit: "weeks" } },
          mostBlocks: null,
        },
      },
      paternity: {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "arrival",
          unit: "days",
          allowance: 10,
          allowanceForSeveral: null,
          window: { opensWeeksBefore: 0, closes: { count: 8, unit: "weeks" } },
          mostBlocks: null,
        },
      },
      bereavement: {
        approval: true,
        backdating: "unlimited",
        counting: { per: "none", unit: "days" },
      },
      marriage: {
        approval: true,
        backdating: "unlimited",
        counting: { per: "none", unit: "days" },
      },
    },
  },
  about: {
    annual:
      "Leave that couldn’t be taken for a good reason is due within 18 months of the year’s end.",
    sickness:
      "Recorded and not counted. No limit on the days off was confirmed.",
    maternity:
      "63 days before the birth and 63 after, which may be moved between the two.",
    paternity:
      "Within 8 weeks of the birth. 5 days more for a father with a childcare course certificate.",
    bereavement:
      "The law gives paid days for family events and leaves the figure to the collective agreement or the employer’s rules, so they’re recorded and not counted.",
    marriage:
      "The law gives paid days for family events and leaves the figure to the collective agreement or the employer’s rules, so they’re recorded and not counted.",
  },
  sources: [
    {
      url: "https://www.dreptonline.ro/legislatie/codul_muncii.php",
      what: "Labour Code, an older consolidation: arts 145 to 153",
      kind: "statute",
      checked: "2026-12-31",
    },
    {
      url: "https://www.rubinian.com/legea-210-1999-concediul-paternal",
      what: "Law 210/1999 on paternity leave, with the changes of 2022: arts 2 and 4",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.contzilla.ro/zilele-libere-ale-angajatilor-in-romania-ghid-2026/",
      what: "2026 guide to days off",
      kind: "secondary",
      checked,
    },
    {
      url: "https://stirileprotv.ro/divers/concediul-paternal-in-2026-care-sunt-drepturile-pe-care-tatii-le-au-in-romania.html",
      what: "Paternity leave in 2026",
      kind: "secondary",
      checked,
    },
    {
      url: "https://www.capital.ro/concediul-de-maternitate-2026-drepturi-si-indemnizatii-pentru-viitoarele-mame-documentele-necesare.html",
      what: "Maternity leave in 2026",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    "The Labour Code was read in an older consolidation. No later change to these articles was found.",
    "Childcare leave, until the child is 2, isn’t in this Policy. Give it a Type of its own.",
  ],
  forEachWorker: [
    `Works in hard or harmful conditions, is blind or has another disability, or is under 18: add 3 days of Annual leave with a Yearly addition. For someone under 18, its last Leave year is the one in which they turn 18. ${cutForPartTimers}`,
    "Has a childcare course certificate: add 5 days to his Paternity leave with an Adjustment, for each child.",
  ],
};
