import type { CountryTemplate } from "../template.ts";

const checked = "2026-12-30";

export const ethiopia: CountryTemplate = {
  country: "ET",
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
          allowance: 16,
          steps: {
            countFrom: "reachedIn",
            list: [
              { months: 24, allowance: 17 },
              { months: 48, allowance: 18 },
              { months: 72, allowance: 19 },
              { months: 96, allowance: 20 },
              { months: 120, allowance: 21 },
              { months: 144, allowance: 22 },
              { months: 168, allowance: 23 },
              { months: 192, allowance: 24 },
              { months: 216, allowance: 25 },
              { months: 240, allowance: 26 },
              { months: 264, allowance: 27 },
              { months: 288, allowance: 28 },
              { months: 312, allowance: 29 },
              { months: 336, allowance: 30 },
              { months: 360, allowance: 31 },
              { months: 384, allowance: 32 },
              { months: 408, allowance: 33 },
              { months: 432, allowance: 34 },
              { months: 456, allowance: 35 },
              { months: 480, allowance: 36 },
              { months: 504, allowance: 37 },
              { months: 528, allowance: 38 },
              { months: 552, allowance: 39 },
              { months: 576, allowance: 40 },
              { months: 600, allowance: 41 },
            ],
          },
          proRate: false,
          accrual: "monthly",
          waitingPeriod: {
            length: 12,
            unit: "months",
            variant: "creditedAtEnd",
          },
          carryOver: {
            tiers: [{ cap: "unlimited", expiryMonths: 36 }],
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
          unit: "calendarDays",
          allowance: 184,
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
          allowance: 120,
          allowanceForSeveral: null,
          window: { opensWeeksBefore: 7, closes: { count: 14, unit: "weeks" } },
          mostBlocks: null,
        },
      },
      paternity: {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "arrival",
          unit: "calendarDays",
          allowance: 3,
          allowanceForSeveral: null,
          window: { opensWeeksBefore: 0, closes: { count: 1, unit: "months" } },
          mostBlocks: 1,
        },
      },
      bereavement: {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "occasion",
          unit: "days",
          proRate: false,
          gives: { allowance: 3, deadline: null, mostBlocks: null },
        },
      },
      marriage: {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "occasion",
          unit: "days",
          proRate: false,
          gives: { allowance: 3, deadline: null, mostBlocks: null },
        },
      },
    },
  },
  about: {
    annual:
      "16 Working days for the first year of service, and one more for every 2 years after it, with no upper limit (art. 77). The first leave comes after a year, and later leave during each year (art. 78). It can be put off for up to 2 years (art. 79). The Carry-over lasts 3 years, as leave earned in one Leave year may fall due only in the next.",
    sickness:
      "Up to 6 months in any 12, in one go or several, with a medical certificate (art. 85). 184 calendar days is the most 6 months can be.",
    maternity:
      "30 consecutive days before the birth and 90 after it (art. 88). The Proclamation’s own print said “working days” in one paragraph, and a corrigendum of January 2020 made it “consecutive”. The Window opens sooner than that, for a baby who comes late.",
    paternity:
      "3 consecutive days when his wife gives birth (art. 81). The law doesn’t say by when, so the Window here is a wide one.",
    bereavement:
      "3 Working days when a spouse, child, grandchild, parent, grandparent, or any other descendant or ascendant, or a brother, sister, uncle or aunt dies, by blood or marriage (art. 81).",
    marriage: "3 Working days for their own marriage (art. 81).",
  },
  sources: [
    {
      url: "https://faolex.fao.org/docs/pdf/eth204430.pdf",
      what: "Labour Proclamation 1156/2019, the Federal Negarit Gazette of 5 September 2019, in Amharic and English: arts. 3, 11, 61 and 76 to 88",
      kind: "statute",
      checked,
    },
    {
      url: "https://fjli.gov.et/Tedocs/E83/CP/A%20PROCLAMATION%20TO%20AMMEND%20MICROFINANCE%20BUSINESS%20PROCLAMATION.pdf",
      what: "Corrigendum 15/2020, the Federal Negarit Gazette of 9 January 2020, p. 12085, on the last page of this file: the days in art. 88(4) are consecutive",
      kind: "statute",
      checked,
    },
    {
      url: "https://wageindicator.org/en-et/work-in-ethiopia/labour-law/annual-leave-and-holidays",
      what: "WageIndicator, updated March 2026: the Proclamation of 2019 is still the one in force. It wrongly gives a day more for every year",
      kind: "secondary",
      checked,
    },
    {
      url: "https://wageindicator.org/en-et/work-in-ethiopia/labour-law/maternity-and-work",
      what: "WageIndicator: reads the 120 days of maternity leave as Working days, as before the corrigendum",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    "The law counts sick leave over the 12 months from the first day of sickness. Here it’s counted over the Leave year.",
    "Sick leave is for someone who has finished an agreed probation, of at most 60 Working days (arts. 11 and 85). Here it starts on the first day.",
    "Unpaid leave of up to 5 consecutive days for exceptional and serious events, twice a year, isn’t here: give it a Type of its own (art. 81).",
    "Leave for union leaders, for labour hearings, and to vote or be a witness isn’t here (arts. 82 and 83). Nor is time off for medical examinations in pregnancy (art. 88).",
    "Managerial employees, domestic workers and other personal service, and the state’s own employees aren’t under this law (art. 3).",
    "No amendment in force was found, but no index of the gazette was checked.",
  ],
  forEachWorker: [
    "Leaves in their first year: the law gives a share of the Annual leave for the time worked (art. 77(5)), but Time shows none before the year is up. Add 1⅓ days for each month worked with an Adjustment, rounded up to a half day.",
    "Has been off sick for some of the last 12 months: when 12 months have passed since the first day of that sickness, the law’s 6 months start again. Add back the days used since their Leave year began with an Adjustment to their Sickness.",
    "Hasn’t given birth when her 30 days end: she has more leave until she does. Add those days to her Maternity leave with an Adjustment, so that she keeps 90 days after the birth.",
    "Is told by a doctor to rest before her Maternity leave: the law gives her paid leave for it. Record it under a Type of its own, so that it uses neither her Maternity leave nor her Sickness.",
    "Gives birth before her 30 days end: her 90 days start then. The law doesn’t give back the days left, though Time still shows them.",
    "Loses the pregnancy, by a doctor’s certificate: record it as Sickness.",
    "Falls sick on Annual leave and is treated in hospital: record those days as Sickness, not Annual leave (art. 79).",
  ],
};
