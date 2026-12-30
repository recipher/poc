import type { CountryTemplate } from "../template.ts";

const checked = "2026-12-30";

export const ghana: CountryTemplate = {
  country: "GH",
  version: 1,
  lawAsOf: "2027-01-01",
  grade: "fits",
  setup: {
    leaveYear: { month: 1, day: 1 },
    holidays: { kind: "fixed" },
    timesheet: null,
    entries: {
      annual: {
        approval: true,
        backdating: "none",
        counting: {
          per: "leaveYear",
          unit: "days",
          allowance: 15,
          proRate: false,
          wholeFirstYear: true,
          accrual: "upfront",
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
          allowanceForSeveral: 98,
          window: {
            opensWeeksBefore: 12,
            closes: { count: 6, unit: "months" },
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
      "15 Working days in each calendar year of service (s.20). Someone who leaves is owed a share for the part of the calendar year they worked (s.30), but joiners have all 15 here, as the Act names no share for them. The Act has no rule for leave left at the year’s end and makes any agreement to give leave up void (s.31), so it all carries over for good.",
    sickness:
      "Recorded and not counted: the Act sets no number of days. Certified sickness doesn’t reduce Annual leave (s.22), and sick days during Annual leave aren’t counted as leave (s.24).",
    maternity:
      "At least 12 weeks, and two more where two or more babies are born (s.57). The law doesn’t say how to share it before and after the birth, so the Window is wide.",
  },
  sources: [
    {
      url: "https://www.ecoi.net/en/file/local/1201125/1504_1217427124_labour-act.pdf",
      what: "Labour Act 2003 (Act 651), on another site: ss.1, 20 to 32, 57 and 73 to 76",
      kind: "statute",
      checked,
    },
    {
      url: "https://gipc.gov.gh/wp-content/uploads/2024/07/LABOUR-ACT-2003-Act-651.pdf",
      what: "Labour Act 2003 (Act 651), on the Ghana Investment Promotion Centre’s site: ss.20 to 31",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.adomonline.com/major-bills-and-acts-passed-by-ghanas-parliament-in-2026/",
      what: "The Acts Parliament passed in 2026, to 23 December: no Labour Act among them",
      kind: "secondary",
      checked,
    },
    {
      url: "https://www.citinewsroom.com/2026/05/new-labour-bill-nears-completion-mahama/",
      what: "The new Labour Bill was still being finished in May 2026",
      kind: "secondary",
      checked,
    },
    {
      url: "https://global.lockton.com/us/en/news-insights/ghana-proposes-enhancements-to-family-leave-entitlements",
      what: "The draft Labour Bill: 14 weeks’ maternity and 5 days’ paternity leave, and none for fathers now",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    "Someone dismissed for a reason that needs no notice is owed no share of the year’s Annual leave (s.30(3)). Here they have one.",
    "In work that stops for part of the year, 200 days worked count as the whole year (s.21). Here a leaver has a share by dates, and a joiner has it all.",
    "The Annual leave rules don’t cover a business that employs only the employer’s family (s.32).",
    "A new Labour Bill would give more, with paternity leave. No sign was found that Parliament has passed it.",
    "The hour a day to nurse a baby isn’t in this Policy (s.57(6)).",
    "The Act gives 15 days “in any calendar year of continuous service” (s.20). It doesn’t say what someone who joins partway through one is due, and guides disagree. Here they have all 15, which can’t be too few. To give them a share, as a leaver has by s.30, turn off the whole first year.",
  ],
  forEachWorker: [
    "Has an abnormal birth: the law gives at least two more weeks (s.57(3)), so add 14 days to their Maternity leave with an Adjustment.",
    "Is ill because of the pregnancy or the birth, as a doctor certifies: the law gives the extra leave the certificate says (s.57(4) and (5)). Record it as Sickness, or add the days to their Maternity leave with an Adjustment.",
  ],
};
