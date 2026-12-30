import type { CountryTemplate } from "../template.ts";

const checked = "2026-12-30";

export const uganda: CountryTemplate = {
  country: "UG",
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
          allowance: 21,
          proRate: false,
          accrual: "monthly",
          waitingPeriod: {
            length: 6,
            unit: "months",
            variant: "creditedAtEnd",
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
        counting: { per: "none", unit: "days" },
      },
      maternity: {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "arrival",
          unit: "days",
          allowance: 60,
          allowanceForSeveral: null,
          window: {
            opensWeeksBefore: 10,
            closes: { count: 16, unit: "weeks" },
          },
          mostBlocks: 1,
        },
      },
      paternity: {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "arrival",
          unit: "days",
          allowance: 4,
          allowanceForSeveral: null,
          window: { opensWeeksBefore: 0, closes: { count: 2, unit: "weeks" } },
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
          gives: {
            cases: [
              {
                name: "Death of a family member or a dependent relative",
                allowance: 3,
                deadline: null,
                mostBlocks: 1,
              },
            ],
          },
        },
      },
      marriage: "none",
    },
  },
  about: {
    annual:
      "7 days for each 4 months of service, 21 a calendar year, after 6 months (s.54 of the Act of 2006, now s.53). The law only says “days”: they’re Working days here, which never give less. It says nothing of leave left at the year’s end, so all of it carries over here.",
    sickness:
      "Recorded and not counted: the law’s limits are for each illness, not a year. The Act of 2006 lets the employer end the contract after 2 months of sickness. The amending Act signed in April 2026 makes it 6 months, 2 on full pay and 4 on half.",
    maternity:
      "60 Working days, at least 4 weeks of them after the birth or a miscarriage (s.56 of the Act of 2006, now s.55).",
    paternity:
      "4 Working days, straight after the birth or a wife’s miscarriage (s.57 of the Act of 2006, now s.56).",
    bereavement:
      "Up to 3 days’ paid absence for each death, and 6 in a calendar year, after 3 months’ service (s.41 of the Act of 2006). It’s in the section on wages, not with the other leave.",
  },
  sources: [
    {
      url: "https://work.co.ug/guides/leave-entitlements-uganda",
      what: "A guide of October 2026, citing the Act as it stood on 5 June 2026: 3 days for a death, 6 a year",
      kind: "secondary",
      checked,
    },
    {
      url: "https://bills.parliament.ug/attachments/Laws%20of%20Uganda%20(Acts)%20-%20THE%20EMPLOYMENT%20ACT,%202006.pdf",
      what: "Employment Act 2006, the Gazette’s copy on Parliament’s site: ss.3, 41 and 54 to 57",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.nrc.no/globalassets/pdf/guidelines/the-right-to-decent-work-in-uganda-new-employment-rights-guides/employment-rights-guide-in-uganda.pdf",
      what: "Norwegian Refugee Council, guide of May 2025: 21, 60 and 4 Working days, by the section numbers of the 2023 edition, and leave left at the year’s end",
      kind: "secondary",
      checked,
    },
    {
      url: "https://mmaks.co.ug/sites/default/files/article-attachments/Amendments%20to%20the%20Emploment%20Act%202026.pdf",
      what: "MMAKS Advocates, May 2026: what the Employment (Amendment) Act 2025 changes, sick leave among it",
      kind: "secondary",
      checked,
    },
    {
      url: "https://onyangoadvocates.com/assets/PDF/Employment%20Amendment%20Act%20Analysis%2021052026.pdf",
      what: "Onyango Advocates, May 2026: the same Act, before it had a starting date",
      kind: "secondary",
      checked,
    },
    {
      url: "https://wageindicator.org/en-ug/work-in-uganda/labour-law/annual-leave-and-holidays",
      what: "WageIndicator, April 2026: 21 days, by the section numbers of the 2023 edition",
      kind: "secondary",
      checked,
    },
    {
      url: "https://wageindicator.org/en-ug/work-in-uganda/labour-law/maternity-and-work",
      what: "WageIndicator, April 2026: 60 Working days of maternity leave",
      kind: "secondary",
      checked,
    },
    {
      url: "https://wageindicator.org/en-ug/work-in-uganda/labour-law/family-responsibilities",
      what: "WageIndicator, April 2026: 4 Working days of paternity leave, and no special leave, though s.41 of the Act has days for a death",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    "Annual leave and sick pay are only for those who work 16 hours a week or more. Here everyone has Annual leave.",
    "Paternity leave is 4 days a year, however many births there are in it. Time gives it for each birth.",
    "The guide of 2025 says that courts let Annual leave pass to the next year only by agreement, and pay for it only where the Worker asked and was refused. Here it always carries over. Set a cap or an end date to limit it.",
    "The law sets no share for people who work fewer days a week, so nobody’s Annual leave is pro-rated.",
    "The text of the Employment (Amendment) Act 2025 couldn’t be opened. By the law firms’ accounts read, it changes sick leave and leaves these amounts alone. None of them had a date for its start, but a guide of October 2026 cites the law as amended from 5 June 2026. Check that before ending a contract over sickness.",
    "The Act was read as passed in 2006. The edition of 2023 renumbered its sections, and its amounts were checked against WageIndicator and a guide of 2025 only.",
    "The law pays for at most 6 days’ absence for deaths in a calendar year, and only after 3 months’ service (s.41 of the Act of 2006). Time doesn’t check either. The law gives no leave for a marriage.",
    "Time, space or a place to breastfeed and care for children aged 3 to 36 months, which the amending Act asks of employers, isn’t leave and isn’t here.",
    "Someone who leaves before 6 months has no Annual leave here. The Act gives leavers a share, but only gives any of it to those with 6 months’ service (s.54).",
  ],
  forEachWorker: [
    "Is ill from the pregnancy or birth, or has a baby who is: her right to come back to her job lasts until 8 weeks after the birth or miscarriage. If her 60 days end sooner, record the rest as Sickness.",
    "Has her baby after the expected date: she keeps at least 4 weeks after the birth. Add any days she’s short of with an Adjustment to her Maternity leave.",
    "Has a miscarriage, or a wife who does: they have the same Maternity or Paternity leave. Record it with the date it happened.",
  ],
};
