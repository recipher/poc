import type { CountryTemplate } from "../template.ts";

/** The day each source here was opened. */
const checked = "2026-12-28";

/** Andorra's statutory minimum. */
export const andorra: CountryTemplate = {
  country: "AD",
  version: 1,
  lawAsOf: "2027-01-01",
  grade: "fits",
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
          unit: "calendarDays",
          allowance: 30,
          accrual: "monthly",
          waitingPeriod: "none",
          carryOver: {
            tiers: [{ cap: "unlimited", expiryMonths: 3 }],
            deficitCarries: false,
            protectedBy: [
              { typeId: "maternity", expiryMonths: 15 },
              { typeId: "paternity", expiryMonths: 15 },
            ],
          },
          schedulingRules: [
            {
              kind: "requirement",
              id: "main-holiday",
              length: { amount: 2, unit: "weeks" },
            },
            { kind: "notice", length: { amount: 45, unit: "days" } },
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
          allowance: 20,
          allowanceForSeveral: 22,
          window: { opensWeeksBefore: 4, closes: { count: 1, unit: "years" } },
          mostBlocks: null,
        },
      },
      paternity: {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "arrival",
          unit: "weeks",
          allowance: 11,
          allowanceForSeveral: 13,
          window: { opensWeeksBefore: 0, closes: { count: 1, unit: "years" } },
          mostBlocks: null,
        },
      },
      bereavement: {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "occasion",
          unit: "calendarDays",
          proRate: false,
          gives: {
            cases: [
              {
                name: "Death of a partner or a relative to the second degree, theirs or their partner’s",
                allowance: 3,
                deadline: null,
                mostBlocks: null,
              },
              {
                name: "The same, with the burial abroad and over 250 km from Andorra",
                allowance: 4,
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
          unit: "calendarDays",
          proRate: false,
          gives: { allowance: 10, deadline: null, mostBlocks: 1 },
        },
      },
    },
  },
  about: {
    annual:
      "30 calendar days a year, weekends and public holidays in them counting.",
    sickness: "Recorded and not counted: the law limits the pay, not the days.",
    maternity: "From 4 weeks before the due date.",
    paternity:
      "10 weeks for a birth in 2027, and 1 more to hold the 4 days’ birth leave, 5 after a caesarean. For the other mother too.",
    marriage:
      "From the day of the ceremony, with 45 days’ notice. For a civil union too.",
  },
  sources: [
    {
      url: "https://www.consellgeneral.ad/fitxers/documents/lleis-2018/llei-31-2018-de-relacions-laborals",
      what: "Labour Relations Act (Llei 31/2018): arts 32, 33, 63, 65 and 67",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.cass.ad/sites/default/files/tramits/cass-0049a_1.pdf",
      what: "Social security’s paternity form: 10 weeks in 2027, then 14, 17 and 20",
      kind: "official",
      checked,
    },
    {
      url: "https://www.cass.ad/sites/default/files/tramits/1biscass---49d-paternitat-disposicio-transitoria-9a.pdf",
      what: "When Llei 6/2026 came into force",
      kind: "official",
      checked,
    },
    {
      url: "https://www.cass.ad/sites/default/files/arxius/CASS_prestaci%C3%B3%20econ%C3%B2mica%20per%20paternitat_persona%20assalariada_fitxa%2004-08-2026_0.pdf",
      what: "Paternity leaflet: 2 weeks more for each extra child, and when to take it",
      kind: "official",
      checked,
    },
  ],
  cannotHold: [
    "Paternity leave grows with the birth’s year: 14 weeks in 2028, 17 in 2029 and 20 in 2030. This Policy has 2027’s.",
    "Llei 6/2026’s own text wasn’t read, only social security’s form and leaflet.",
    "The first 2 weeks of paternity leave follow the birth leave, and the rest starts by the day after the mother’s ends. Time only gives a Window of a year.",
    "Annual leave is earned for only the first 4 months of an ordinary sickness. Here it always is.",
    "Up to 9 months after a birth, a parent may be away for a quarter of each day. That isn’t in this Policy.",
  ],
  forEachWorker: [
    "Has a baby in 2028 or later: change the Allowance each January, and add the difference for a birth just before it with an Adjustment.",
    "Has three or more babies at once: add 2 weeks for each child after the second to their Maternity and Paternity leave with an Adjustment.",
    "Has a child with a disability: add 2 weeks to their Paternity leave with an Adjustment, and check whether the Maternity leave grows too.",
    "Had a baby in 2026: take their Paternity leave down to the 6 weeks of that year, plus the birth leave, with an Adjustment.",
  ],
};
