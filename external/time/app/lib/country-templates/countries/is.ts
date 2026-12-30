import type { CountryTemplate } from "../template.ts";

const checked = "2026-12-28";

export const iceland: CountryTemplate = {
  country: "IS",
  version: 2,
  lawAsOf: "2027-01-01",
  grade: "fits",
  setup: {
    leaveYear: { day: 1, month: 5 },
    holidays: { kind: "fixed" },
    timesheet: null,
    entries: {
      annual: {
        approval: true,
        backdating: "none",
        counting: {
          per: "leaveYear",
          unit: "days",
          allowance: 24,
          proRate: true,
          scalesUp: true,
          accrual: "monthly",
          canBeTaken: "nextYear",
          waitingPeriod: "none",
          carryOver: {
            tiers: [{ cap: "unlimited", expiryMonths: 12 }],
            deficitCarries: false,
            protectedBy: [
              { typeId: "sickness", expiryMonths: 24 },
              { typeId: "maternity", expiryMonths: 24 },
              { typeId: "paternity", expiryMonths: 24 },
            ],
          },
          schedulingRules: [
            {
              kind: "requirement",
              id: "summer-block",
              length: { amount: 2, unit: "weeks" },
              season: { from: { day: 2, month: 5 }, to: { day: 15, month: 9 } },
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
          allowance: 27,
          allowanceForSeveral: 54,
          window: { opensWeeksBefore: 5, closes: { count: 2, unit: "years" } },
          mostBlocks: null,
        },
      },
      paternity: {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "arrival",
          unit: "weeks",
          allowance: 27,
          allowanceForSeveral: 54,
          window: { opensWeeksBefore: 5, closes: { count: 2, unit: "years" } },
          mostBlocks: null,
        },
      },
      bereavement: {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "occasion",
          unit: "weeks",
          proRate: false,
          gives: {
            cases: [
              {
                name: "Death of a child under 18, or a stillbirth after 22 weeks",
                allowance: 27,
                deadline: { by: "finish", count: 2, unit: "years" },
                mostBlocks: null,
              },
              {
                name: "Death of a spouse or cohabiting partner, with a child under 18",
                allowance: 27,
                deadline: { by: "finish", count: 2, unit: "years" },
                mostBlocks: null,
              },
              {
                name: "A miscarriage after 18 weeks",
                allowance: 14,
                deadline: { by: "finish", count: 2, unit: "years" },
                mostBlocks: null,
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
      "2 days a month from May to April, taken in the next year, by its 30 April.",
    sickness: "Recorded and not counted: the law limits the pay, not the days.",
    maternity:
      "6 months for each parent, of which 6 weeks may pass to the other. A month of it may come before the due date.",
    paternity: "The same 6 months, for the other mother too.",
    bereavement:
      "6 months, 3 after a miscarriage, in periods of 2 weeks or more. Widened to a partner’s death on 1 January 2026.",
  },
  sources: [
    {
      url: "https://www.althingi.is/lagas/nuna/1987030.html",
      what: "Holiday Allowance Act (30/1987), as in force on 1 October 2026: arts. 3, 4, 6, 7 and 13",
      kind: "statute",
      checked: "2026-12-30",
    },
    {
      url: "https://www.ministryoffinance.is/media/velferdarraduneyti-media/media/acrobat-enskar_sidur/16012012_Holiday-Allowance-Act-No-30-1987.pdf",
      what: "Holiday Allowance Act (30/1987), in English as amended to 2011: arts 3, 4 and 6",
      kind: "statute",
      checked,
    },
    {
      url: "https://vinnurettur.asi.is/vinnurettarvefur/vinnurettur/icelandic-labour-law/holidays-and-holiday-allowance/",
      what: "Holiday rights, by the union confederation",
      kind: "secondary",
      checked,
    },
    {
      url: "https://island.is/umsokn-um-faedingarorlof/rettur-til-faedingarorlofs",
      what: "Parental leave: 6 months each, and from a month before",
      kind: "official",
      checked,
    },
    {
      url: "https://www.stjornarradid.is/efst-a-baugi/frettir/stok-frett/2025-06-30-Ny-log-Lengra-faedingarorlof-fyrir-fjolburaforeldra-og-vegna-veikinda-a-medgongu",
      what: "The 2025 act: 6 months more for each extra child",
      kind: "official",
      checked,
    },
    {
      url: "https://island.is/s/vinnumalastofnun/frett/breytingar-a-loegum-um-faedingar-og-foreldraorlof",
      what: "The same act, from the office that pays the leave",
      kind: "official",
      checked,
    },
    {
      url: "https://island.is/sorgarleyfi",
      what: "Bereavement leave: 6 and 3 months",
      kind: "official",
      checked,
    },
    {
      url: "https://island.is/s/vinnumalastofnun/frett/breytingar-a-loegum-um-sorgarleyfi",
      what: "Bereavement leave for a partner’s death, from 2026",
      kind: "official",
      checked,
    },
  ],
  cannotHold: [
    "The Holiday Allowance Act has leave missed through illness taken as soon as possible after it, with no limit, and doesn’t mention family leave. The 24 months here are this template’s own choice.",
    "The acts on parental and bereavement leave couldn’t be opened. Those figures are from the state’s pages.",
    "With two or more babies the parents share 6 months more for each extra child. Here each of them has the whole of it for one, and Time can’t see the other’s share.",
    "Months are given in whole weeks, rounded up: 27 for 6 months.",
  ],
  forEachWorker: [
    "Was employed before Time was in use: add what they haven’t taken of the Annual leave they earned to last 30 April to this Leave year with an Adjustment.",
    "Takes leave outside 2 May to 15 September because the employer asked, and has no more leave than the law gives: add a quarter of those days with an Adjustment.",
    "Passes up to 6 weeks to the other parent: take them off one with an Adjustment and add them to the other.",
    "Has three or more babies at once: add 27 weeks for each child after the second with an Adjustment.",
    "Is the only parent, is seriously ill from the pregnancy or the birth, or has a child who is ill or in hospital: check the months the law adds, and add them with an Adjustment.",
  ],
};
