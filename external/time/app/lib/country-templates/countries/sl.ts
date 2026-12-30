import type { CountryTemplate } from "../template.ts";

const checked = "2026-12-30";

/** Sierra Leone’s statutory minimum, by the Employment Act of 2023. */
export const sierraLeone: CountryTemplate = {
  country: "SL",
  version: 1,
  lawAsOf: "2027-01-01",
  grade: "workaround",
  setup: {
    leaveYear: { from: "startDate", months: 0 },
    holidays: { kind: "fixed" },
    timesheet: null,
    entries: {
      annual: {
        approval: true,
        backdating: "none",
        counting: { per: "none", unit: "days" },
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
          allowance: 14,
          allowanceForSeveral: null,
          window: {
            opensWeeksBefore: 14,
            closes: { count: 20, unit: "weeks" },
          },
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
          window: { opensWeeksBefore: 0, closes: { count: 3, unit: "months" } },
          mostBlocks: null,
        },
      },
      bereavement: "none",
      marriage: "none",
    },
  },
  about: {
    annual:
      "Recorded and not counted: the Act gives leave every year, in the year it’s due, but no number of days (s.71). Set the number your contracts or your trade’s agreement give.",
    sickness:
      "Recorded and not counted: the Act gives sick leave on a medical certificate, without a limit (s.78).",
    maternity:
      "At least 14 weeks on full pay (s.72), 6 of them after the birth (reg. 22). The Act doesn’t say how early it may start, so the Window here is a wide one.",
    paternity:
      "2 weeks on full pay, on the birth of his child (s.77). The Act doesn’t say by when, so the Window here is a wide one.",
  },
  sources: [
    {
      url: "https://sierralii.gov.sl/akn/sl/act/2023/15/eng@2023-05-11",
      what: "Employment Act 2023 (Act 15 of 2023), on SierraLII: ss.41, 71, 72, 77, 78 and 116",
      kind: "statute",
      checked,
    },
    {
      url: "https://faolex.fao.org/docs/pdf/sie223892.pdf",
      what: "The same Act as printed, on FAOLEX",
      kind: "statute",
      checked,
    },
    {
      url: "https://faolex.fao.org/docs/pdf/sie223893.pdf",
      what: "Employment Regulations 2023 (S.I. 10 of 2023), on FAOLEX: regs. 22 to 24 and 73",
      kind: "statute",
      checked,
    },
    {
      url: "https://faolex.fao.org/docs/pdf/sie216381.pdf",
      what: "Gender Equality and Women’s Empowerment Act 2022, on FAOLEX: at least 14 weeks’ paid maternity leave",
      kind: "statute",
      checked,
    },
    {
      url: "https://wageindicator.org/en-sl/work-in-sierra-leone/collective-bargaining-agreement/the-sierra-leone-gazette-extraordinary-terms-and-conditions-of-service-of-all-servicer-trade-2020",
      what: "WageIndicator’s copy of the services trade’s terms, gazetted in 2020: 21 to 38 Working days’ Annual leave",
      kind: "secondary",
      checked,
    },
    {
      url: "https://wageindicator.org/en-sl/work-in-sierra-leone/collective-bargaining-agreement/sierra-leone-association-of-manufacturers-cba-2023",
      what: "WageIndicator’s copy of the manufacturers’ agreement of 2023: 18 to 27 Working days’ Annual leave",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    "The Act gives Annual leave every year without saying how many days (s.71), so here it’s recorded and not counted. Change it to count the days your trade’s agreement or your contracts give.",
    "Agreements for a trade often set the number. In copies read on WageIndicator, services give 21 Working days in the first 3 years and more later, and manufacturers 18. Check the gazetted text of your own trade’s: it may bind you, and may give leave for other reasons too.",
    "The Act gives a month’s basic pay as a leave allowance for each completed year, and a month and a half’s where the employer keeps someone from taking their leave (s.71). Time doesn’t work out pay.",
    "The Act gives paternity leave at most once a year (s.77). Time gives it for each Arrival.",
    "Neither the Act nor its Regulations give leave for a death or a marriage.",
    "Breaks to breastfeed, where the employer’s circumstances allow, aren’t in this Policy (reg. 24).",
    "The Industrial Relations and Trade Union Act 2024, on agreements for a trade, couldn’t be opened.",
  ],
  forEachWorker: [
    "Has her baby after the expected date: the time before the birth may be extended, and she keeps at least 6 weeks after it. Add any days she’s short of with an Adjustment to her Maternity leave (reg. 22).",
    "Is ill from the pregnancy or the birth, or her baby is, once her 14 weeks are over: record it as Sickness. She keeps her right to return for 20 weeks after the birth (s.72).",
  ],
};
