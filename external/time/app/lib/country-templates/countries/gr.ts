import type { CountryTemplate } from "../template.ts";

/** The day each source here was opened. */
const checked = "2026-12-28";

/** Greece’s statutory minimum. */
export const greece: CountryTemplate = {
  country: "GR",
  version: 1,
  lawAsOf: "2027-01-01",
  grade: "workaround",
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
          steps: {
            countFrom: "reachedIn",
            list: [
              { months: 12, allowance: 21 },
              { months: 24, allowance: 22 },
              { months: 120, allowance: 25 },
              { months: 276, allowance: 26 },
            ],
          },
          proRate: true,
          scalesUp: true,
          wholeFirstYear: false,
          accrual: "upfront",
          waitingPeriod: "none",
          carryOver: {
            tiers: [{ cap: "unlimited", expiryMonths: 3 }],
            deficitCarries: false,
            protectedBy: [],
          },
          schedulingRules: [
            {
              kind: "requirement",
              id: "one-week",
              length: { amount: 1, unit: "weeks" },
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
          unit: "weeks",
          allowance: 17,
          allowanceForSeveral: null,
          window: { opensWeeksBefore: 8, closes: { count: 17, unit: "weeks" } },
          mostBlocks: null,
        },
      },
      paternity: {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "arrival",
          unit: "days",
          allowance: 14,
          allowanceForSeveral: null,
          window: { opensWeeksBefore: 1, closes: { count: 2, unit: "months" } },
          mostBlocks: null,
        },
      },
      bereavement: {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "occasion",
          unit: "days",
          proRate: false,
          gives: {
            cases: [
              {
                name: "Death of a child",
                allowance: 20,
                deadline: null,
                mostBlocks: null,
              },
              {
                name: "Death of a spouse, parent, brother, sister or in-law",
                allowance: 2,
                deadline: null,
                mostBlocks: null,
              },
            ],
          },
        },
      },
      marriage: {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "occasion",
          unit: "days",
          proRate: false,
          gives: { allowance: 5, deadline: null, mostBlocks: null },
        },
      },
    },
  },
  about: {
    annual:
      "20 days in the first year, 21 in the second and 22 from the third, then 25 and 26 by service. More on a six-day week. The 26th is due after 25 years with any employers: here it comes at 23, to be on time for someone whose Service date leaves out 2 years.",
    sickness:
      "Recorded and not counted. No limit on the days off was confirmed.",
    maternity: "8 weeks before the due date and 9 after the birth.",
    paternity: "From 2 days before the birth.",
    bereavement:
      "In-laws are those of the same line and degree as the relatives named.",
    marriage: "For a civil partnership too. 6 days on a six-day week.",
  },
  sources: [
    {
      url: "https://alfavita.gr/sites/default/files/2026-06/%CE%9F%CE%94%CE%97%CE%93%CE%9F%CE%A3-2026-%CE%93%CE%99%CE%91-%CE%A4%CE%97%CE%9D-%CE%95%CE%A4%CE%97%CE%A3%CE%99%CE%91-%CE%91%CE%94%CE%95%CE%99%CE%91-%CE%9A%CE%91%CE%99-%CE%A4%CE%9F-%CE%95%CE%A0%CE%99%CE%94%CE%9F%CE%9C%CE%91-%CE%91%CE%94%CE%95%CE%99%CE%91%CE%A3.pdf",
      what: "2026 guide to annual leave, citing the Labour Code’s articles",
      kind: "secondary",
      checked,
    },
    {
      url: "https://www.taxheaven.gr/news/71267/kepeagsee-ethsia-adeia-anapsyxhs-ergazomenwn",
      what: "The unions’ information centre on annual leave: 25 days after 10 or 12 years, and 26 after 25",
      kind: "secondary",
      checked,
    },
    {
      url: "https://www.kepea.gr/adeia-patrotitas-1",
      what: "The unions’ information centre: paternity leave",
      kind: "secondary",
      checked,
    },
    {
      url: "https://www.kepea.gr/adeia-gamou",
      what: "The same: marriage leave",
      kind: "secondary",
      checked,
    },
    {
      url: "https://www.kepea.gr/adeia-logo-thanatoy-syggenoys",
      what: "The same: leave when a relative dies",
      kind: "secondary",
      checked,
    },
    {
      url: "https://www.kepea.gr/adeia-penthoynton-goneon",
      what: "The same: leave when a child dies",
      kind: "secondary",
      checked,
    },
    {
      url: "https://boundlesshq.com/guides/greece/leave/",
      what: "Maternity leave’s weeks before and after the birth",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    "The 25 days come after 10 years with this employer or 12 with any. Time counts one length of service, so the years elsewhere go into the Service date less 2.",
    "The Labour Code was read only through guides that cite it.",
    "Half of the year’s leave must be granted between 1 May and 30 September.",
    "The mother’s further 9 months of special maternity leave, paid by the state, isn’t in this Policy. Give it a Type of its own.",
    "From the third calendar year Annual leave falls due whole on 1 January. Time still cuts it to a share for someone who leaves part-way through a Leave year.",
  ],
  forEachWorker: [
    "Worked for other employers for more than 2 years: set their Service date earlier by those years less 2. They then have 22 days or more from the start, where the law asks for 20 and 21 at first.",
    "Works a six-day week: add a day to their Marriage leave with an Adjustment.",
    "Has their baby after the due date: add the days it was late, in whole weeks, to their Maternity leave with an Adjustment.",
    "Has a baby in hospital: make the father’s Paternity leave Window close later with an Adjustment.",
    "Leaves part-way through a Leave year, in their third calendar year or later: give them the whole of that year’s Annual leave, not a share, with an Adjustment.",
  ],
};
