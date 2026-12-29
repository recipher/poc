import type { CountryTemplate } from "../template.ts";

/** The day each source here was opened. */
const checked = "2026-12-28";

/** Syria’s statutory minimum, by Labour Law 17 of 2010. */
export const syria: CountryTemplate = {
  country: "SY",
  version: 1,
  lawAsOf: "2027-01-01",
  grade: "fits",
  setup: {
    leaveYear: {
      from: "startDate",
      months: 0,
    },
    holidays: {
      kind: "fixed",
    },
    timesheet: null,
    entries: {
      annual: {
        approval: true,
        backdating: "none",
        counting: {
          per: "leaveYear",
          unit: "days",
          allowance: 14,
          steps: {
            countFrom: "reachedIn",
            list: [
              {
                months: 60,
                allowance: 21,
              },
              {
                months: 120,
                allowance: 30,
              },
            ],
          },
          proRate: false,
          wholeFirstYear: false,
          accrual: "upfront",
          waitingPeriod: "none",
          carryOver: {
            tiers: [
              {
                cap: "unlimited",
                expiryMonths: 12,
              },
            ],
            deficitCarries: false,
            protectedBy: [],
          },
          schedulingRules: [
            {
              kind: "requirement",
              id: "six-days",
              length: {
                amount: 6,
                unit: "days",
              },
            },
          ],
        },
      },
      sickness: {
        approval: false,
        backdating: "unlimited",
        counting: {
          per: "leaveYear",
          unit: "days",
          allowance: 180,
          proRate: false,
          wholeFirstYear: true,
          accrual: "upfront",
          waitingPeriod: "none",
          carryOver: {
            tiers: [
              {
                cap: null,
                expiryMonths: null,
              },
            ],
            deficitCarries: false,
            protectedBy: [],
          },
        },
      },
      maternity: {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "arrival",
          unit: "calendarDays",
          allowance: 120,
          allowanceForSeveral: null,
          window: {
            opensWeeksBefore: 9,
            closes: {
              count: 18,
              unit: "weeks",
            },
          },
          mostBlocks: 1,
        },
      },
      paternity: "none",
      bereavement: {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "occasion",
          unit: "days",
          proRate: false,
          gives: {
            allowance: 5,
            deadline: null,
            mostBlocks: 1,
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
          gives: {
            allowance: 7,
            deadline: null,
            mostBlocks: 1,
          },
        },
      },
    },
  },
  about: {
    annual:
      "21 days after 5 years and 30 after 10. The law leaves out Holidays and weekly days off, so they’re Working days, not pro-rated for someone who works fewer.",
    sickness:
      "90 days on 70% of pay and 90 on 80%. Recorded in Working days, not pro-rated, as the law names no Unit.",
    maternity:
      "120 days for a first child, 90 for a second and 75 for a third. Here every birth has 120. The law asks for 6 months’ service first, and here nobody has to wait.",
    bereavement:
      "For a parent, grandparent, child, grandchild, brother, sister or partner.",
    marriage:
      "Once, after 6 months. The law names no Unit, so they’re Working days here.",
  },
  sources: [
    {
      url: "https://watchlist.org/wp-content/uploads/labour-law-no.-17-of-2010.pdf",
      what: "Labour Law 17 of 2010, in English: arts. 121 and 155 to 176. It misprints the first 14 days as 24",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.mohamah.net/law/%d9%86%d8%b5%d9%88%d8%b5-%d9%88-%d9%85%d9%88%d8%a7%d8%af-%d8%a7%d9%84%d9%82%d8%a7%d9%86%d9%88%d9%86-%d8%b1%d9%82%d9%85-17-%d9%84%d9%84%d8%b9%d8%a7%d9%85-2010-%d8%a7%d9%84%d9%85%d8%aa%d8%b9%d9%84%d9%82/",
      what: "The same in Arabic: art. 167, sick leave within one contract year",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.NRC.no/globalassets/pdf/guidelines/guide-to-employment-rights/syria-employment-rights-guide---english.pdf",
      what: "14 days for the first 5 years",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    "Maternity leave falls with each birth. Here it never does, which gives more.",
    "A new labour law was being drafted in 2026, and what is applied since the change of government wasn’t confirmed.",
    "The north-east has had rules of its own, which weren’t checked.",
    "Marriage leave is once in a job. Time gives it for each marriage.",
    "A further unpaid month after maternity leave, and 30 unpaid days a year, may be asked for. Neither is here.",
    "The law gives the year’s Sickness whole. Time cuts it to a share for someone who leaves part-way through a Leave year.",
  ],
  forEachWorker: [
    "Is over 50, with under 10 years’ service: bring their Annual leave to 30 days each Leave year with an Adjustment.",
    "Does arduous or hazardous work, or works in a remote area: add 7 days of Annual leave each Leave year with an Adjustment.",
    "Goes on Hajj, or on a Christian pilgrimage: the law gives 30 days, or 7, once, after 5 years. Record it under a Type of its own.",
    "Leaves part-way through a Leave year: give them the whole of that year’s Sickness, not a share, with an Adjustment.",
  ],
};
