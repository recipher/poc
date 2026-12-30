import type { CountryTemplate } from "../template.ts";

const checked = "2026-12-30";

/** Zimbabwe’s statutory minimum, by the Labour Act. */
export const zimbabwe: CountryTemplate = {
  country: "ZW",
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
          unit: "calendarDays",
          allowance: 0,
          steps: {
            countFrom: "reachedIn",
            list: [
              {
                months: 12,
                allowance: 31,
              },
            ],
          },
          accrual: "monthly",
          waitingPeriod: "none",
          carryOver: {
            tiers: [
              {
                cap: 90,
                expiryMonths: null,
              },
            ],
            deficitCarries: false,
            protectedBy: [],
          },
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
          wholeLastYearFrom: "first",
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
          allowance: 98,
          allowanceForSeveral: null,
          window: {
            opensWeeksBefore: 9,
            closes: {
              count: 15,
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
          per: "leaveYear",
          unit: "days",
          allowance: 12,
          proRate: false,
          wholeFirstYear: true,
          wholeLastYearFrom: "first",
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
      marriage: "none",
    },
  },
  about: {
    annual:
      "Vacation leave: one twelfth of the time worked, with nothing earned in the first year (s.14A). Saturdays, Sundays and Holidays inside it count. A twelfth of a year is just over 30 days, so here it’s 31. It builds up to 90 days.",
    sickness:
      "90 days on full pay in each year of service, then up to 90 on half pay where a doctor thinks the Worker will be able to return (s.14). Here all 180 come at once. The law says only “days”: they’re Working days here, which never give less.",
    maternity:
      "98 days on full pay, starting between 45 and 21 days before the expected date (s.18). Since 2023 it needs no length of service, and has no limit on how many times.",
    bereavement:
      "Special leave: one amount of 12 days a calendar year, on full pay, for the death of a spouse, parent, child or legal dependant, or any other justifiable compassionate ground (s.14B). The same 12 cover being kept away for an infectious disease, being called as a witness, trade union meetings, and being held for questioning by the police. Don’t add a second Type for those.",
  },
  sources: [
    {
      url: "https://faolex.fao.org/docs/pdf/zim221727.pdf",
      what: "Labour Act [Chapter 28:01] with its changes up to Act 3 of 2016, an unofficial copy on FAOLEX: ss.3, 13, 14, 14A, 14B and 18",
      kind: "statute",
      checked: checked,
    },
    {
      url: "https://faolex.fao.org/docs/pdf/zim221734.pdf",
      what: "Labour Amendment Act 11 of 2023, on FAOLEX, whole: its s.11 changes maternity leave, and nothing in it changes the other leave",
      kind: "statute",
      checked: checked,
    },
    {
      url: "https://wiego.org/wp-content/uploads/2019/09/Zimbabwe-Labour-Domestic-Workers-Employment-Regulations-1992.pdf",
      what: "Labour (Domestic Workers) Employment Regulations 1992, an unofficial copy: s.13",
      kind: "statute",
      checked: checked,
    },
    {
      url: "https://chambers.com/practice-guides/guides/employment-2026/zimbabwe/law-and-practice",
      what: "Chambers, 2026: the same leave, and none for fathers",
      kind: "secondary",
      checked: checked,
    },
    {
      url: "https://wageindicator.org/en-zw/work-in-zimbabwe/labour-law/maternity-and-work",
      what: "WageIndicator, April 2026: maternity leave whatever the length of service",
      kind: "secondary",
      checked: checked,
    },
    {
      url: "https://wageindicator.org/en-zw/work-in-zimbabwe/labour-law/family-responsibilities",
      what: "WageIndicator, April 2026: 12 days of special leave a year",
      kind: "secondary",
      checked: checked,
    },
    {
      url: "https://registercompany.co.zw/employment/labour-act",
      what: "A company registration firm’s page, which claims 10 days of paternity leave from 2025 and names no law. Not relied on",
      kind: "secondary",
      checked: checked,
    },
  ],
  cannotHold: [
    "Annual leave stops being earned at 90 days. Here up to 90 carry over and the new year’s are added, so a Balance can pass 90.",
    "The 12 days of special leave are for a calendar year. Here they follow the Leave year, which runs from the Start date.",
    "The second 90 days of sick leave need a doctor’s opinion that the Worker will be able to return. Time doesn’t check that.",
    "The law names no leave for a father or for a marriage. One website says fathers have had 10 days since 2025, but it names no law, and none was found.",
    "Collective agreements for single industries, which bind every employer in them, often set other leave. They weren’t read: check the one for each Account’s industry.",
    "Domestic workers have regulations of their own, with 1½ Working days of Annual leave a month (s.13). The state’s own employees aren’t under this Act.",
    "The Act was read as it stood in 2016, with the changes of 2023. No later change was found, but no newer whole copy could be opened.",
    "An hour a day to nurse a baby, for up to 6 months, isn’t in this Policy (s.18(8)).",
  ],
  forEachWorker: [
    "Uses Bereavement leave late in one calendar year and needs it again early in the next, within one Leave year: the law gives a new 12 days from January. Add the days they’re short of with an Adjustment.",
    "Has sick leave refused beyond the first 90 days, because no doctor supports it: take off up to 90 days with a negative Adjustment.",
  ],
};
