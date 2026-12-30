import type { CountryTemplate } from "../template.ts";

const checked = "2026-12-30";

/** South Sudan’s statutory minimum, by the Labour Act of 2017. */
export const southSudan: CountryTemplate = {
  country: "SS",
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
          allowance: 21,
          steps: {
            countFrom: "reachedIn",
            list: [
              { months: 36, allowance: 25 },
              { months: 180, allowance: 30 },
            ],
          },
          proRate: false,
          wholeFirstYear: false,
          wholeLastYearFrom: "first",
          accrual: "upfront",
          waitingPeriod: {
            length: 12,
            unit: "months",
            variant: "nothingUntilEnd",
          },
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
            tiers: [{ cap: null, expiryMonths: null }],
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
          allowance: 90,
          allowanceForSeveral: null,
          window: { opensWeeksBefore: 6, closes: { count: 14, unit: "weeks" } },
          mostBlocks: null,
        },
      },
      paternity: {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "arrival",
          unit: "weeks",
          allowance: 2,
          allowanceForSeveral: null,
          window: { opensWeeksBefore: 0, closes: { count: 3, unit: "weeks" } },
          mostBlocks: 1,
        },
      },
      bereavement: {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "leaveYear",
          unit: "days",
          allowance: 3,
          proRate: false,
          wholeFirstYear: true,
          wholeLastYearFrom: "first",
          accrual: "upfront",
          waitingPeriod: {
            length: 3,
            unit: "months",
            variant: "creditedAtEnd",
          },
          carryOver: {
            tiers: [{ cap: null, expiryMonths: null }],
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
      "21 working days a year after 1 year’s service, 25 after 3 and 30 after 15 (s.60). What isn’t taken builds up from year to year.",
    sickness:
      "12 days on full pay for each year of service (s.63). The Act says only “days”: they’re Working days here, which never give less.",
    maternity:
      "90 days, all of them after the birth (s.64). The Window opens 6 weeks before it, for someone who starts early.",
    paternity:
      "2 weeks, to be taken within 3 days after the birth, or straight after a miscarriage (s.65).",
    bereavement:
      "3 days a year of compassionate leave, after 3 months’ service, for the death of a family member, or the illness or injury of a child or spouse (s.66). Record all of it here.",
  },
  sources: [
    {
      url: "https://faolex.fao.org/docs/pdf/ssd220638E.pdf",
      what: "Labour Act 2017 (Act 64), in English, on the FAO’s legal database: ss.5 and 56 to 70, and the sample contract",
      kind: "statute",
      checked,
    },
    {
      url: "https://wageindicator.org/en-ss/work-in-south-sudan/labour-law/annual-leave-and-holidays",
      what: "WageIndicator, updated April 2026: the Act of 2017 still applies, with the same amounts",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    "After maternity leave, the Act gives 45 days of working half days to breastfeed (s.64). Time doesn’t hold them: agree them outside it, or give them a Type of their own.",
    "The Act gives no Annual leave in the first year, and nothing for it to someone who leaves sooner. The sample contract at the end of the Act gives a share for each full month, so an employer who uses it owes that.",
    "Unpaid leave, for religious or cultural ceremonies, care of a family member, study or going with a spouse abroad, can’t be unreasonably refused (s.67). Leave for union training and events is paid (s.62). Neither is here: give each a Type of its own.",
    "The law names no leave for a marriage.",
    "A ministry official has spoken of regulations under the Act, but none was found. No amendment was found either.",
    "The army, police and other organised forces, national security, judges, government lawyers, diplomats and constitutional post holders aren’t under this Act.",
  ],
  forEachWorker: [
    "Starts her Maternity leave before the birth: the Act keeps 90 days for after it. Add the days taken before with an Adjustment.",
    "Has a miscarriage or a stillborn baby: she has 6 weeks from that day, not the 90 days Time shows. Put in that day as the Arrival’s date. Her husband has his 2 weeks after a miscarriage too.",
    "Was recruited over 100 kilometres from the place of work, or had to move that far for it: add 4 days of Annual leave with a Yearly addition (s.69).",
    "Works 4 days a week or fewer: the Act doesn’t give them the 3 days of compassionate leave, though Time shows them.",
  ],
};
