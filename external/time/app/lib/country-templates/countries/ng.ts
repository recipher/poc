import type { CountryTemplate } from "../template.ts";

const checked = "2026-12-30";

export const nigeria: CountryTemplate = {
  country: "NG",
  version: 1,
  lawAsOf: "2027-01-01",
  grade: "fits",
  setup: {
    leaveYear: { from: "startDate", months: 0 },
    holidays: { kind: "fixed" },
    timesheet: null,
    entries: {
      annual: {
        approval: true,
        backdating: "none",
        counting: {
          per: "leaveYear",
          unit: "days",
          allowance: 6,
          proRate: false,
          accrual: "monthly",
          canBeTaken: "nextYear",
          waitingPeriod: "none",
          carryOver: {
            tiers: [{ cap: "unlimited", expiryMonths: null }],
            deficitCarries: false,
            protectedBy: [],
          },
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
          allowance: 84,
          allowanceForSeveral: null,
          window: {
            opensWeeksBefore: 10,
            closes: { count: 4, unit: "months" },
          },
          mostBlocks: null,
        },
      },
      paternity: "none",
      bereavement: "none",
      marriage: "none",
    },
  },
  about: {
    annual:
      "At least 6 Working days after each 12 months of service (s.18). Someone who leaves after six months or more is owed pay for the part of the year they’ve worked. Leave may be put off by agreement until 24 months have been worked, and the Act never lets it lapse, so here it’s kept for good.",
    sickness:
      "Recorded and not counted: the Act’s 12 Working days a calendar year limit the sick pay, not the leave (s.16).",
    maternity:
      "From up to six weeks before the expected date to six weeks after the birth (s.54). It’s for any woman in industry, commerce or farming, from her first day. Only the pay needs six months’ service.",
  },
  sources: [
    {
      url: "https://lawsofnigeria.placng.org/laws/L1.pdf",
      what: "Labour Act, chapter L1 of the Laws of the Federation, on PLAC’s site: ss.16, 18, 54 and 91",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.ilo.org/sites/default/files/2026-06/ILC114-CAN-D-Nigeria-C98-%5BNORMES-260520-010%5D-EN.pdf",
      what: "The government to the ILO, May 2026: the Labour Standards Bill is still being drafted",
      kind: "official",
      checked,
    },
    {
      url: "https://wageindicator.org/en-ng/work-in-nigeria/labour-law/maternity-and-work",
      what: "WageIndicator, April 2026: maternity leave is still 12 weeks by s.54",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    "The Act’s Annual leave is for manual and clerical workers. It leaves out administrative, executive, technical and professional staff, and some sales staff (s.91), whose contracts set theirs. Here everyone has it.",
    "Someone who leaves with less than six months worked since they last earned Annual leave is owed none for that time (s.18(4)). Here they have a share.",
    "The law gives leave before the birth by the expected date. Here a mother whose baby comes early keeps the days she hadn’t used.",
    "Half an hour twice a day to nurse a baby isn’t in this Policy (s.54).",
  ],
  forEachWorker: [
    "Is under 16: they’re due 12 Working days (s.18(1)), so add 6 days of Annual leave with a Yearly addition. Its last Leave year is the one in which they turn 16.",
    "Has their baby after the expected date: add the days it was late to their Maternity leave with an Adjustment.",
    "Is ill because of the pregnancy or the birth, as a doctor certifies: the law protects a longer absence (s.54(4)). Record it as Sickness.",
  ],
};
