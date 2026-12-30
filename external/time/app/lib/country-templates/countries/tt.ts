import type { CountryTemplate } from "../template.ts";

const checked = "2026-12-30";

/** Trinidad and Tobago’s statutory minimum: the Maternity Protection Act alone, as no general law gives annual or sick leave. */
export const trinidadAndTobago: CountryTemplate = {
  country: "TT",
  version: 1,
  lawAsOf: "2027-01-01",
  grade: "fits",
  setup: {
    leaveYear: { from: "startDate", months: 0 },
    holidays: { kind: "fixed" },
    timesheet: null,
    entries: {
      annual: "none",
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
          window: { opensWeeksBefore: 8, closes: { count: 14, unit: "weeks" } },
          mostBlocks: 1,
        },
      },
      paternity: "none",
      bereavement: "none",
      marriage: "none",
    },
  },
  about: {
    sickness:
      "Recorded and not counted: no law gives sick leave to every Worker. Wage orders give 14 Working days a year in shops, in catering and to household assistants.",
    maternity:
      "14 weeks, from up to 6 weeks before the due date (s.9). They run from the day she starts, and stay whole if the baby comes early or dies (s.7). The Act asks for 12 months’ employment by the due date (s.8). Here nobody has to wait. The Window opens 2 weeks sooner, for a baby who comes late.",
  },
  sources: [
    {
      url: "https://rgd.legalaffairs.gov.tt/laws2/alphabetical_list/lawspdfs/45.57.pdf",
      what: "Maternity Protection Act, Chap. 45:57, in the government’s edition to the end of 2016: ss.7 to 10",
      kind: "statute",
      checked,
    },
    {
      url: "https://laws.gov.tt/ttdll-web2/revision/download/79174?type=act",
      what: "Maternity Protection Act, Chap. 45:57, in the government’s unofficial edition to the end of 2014: ss. 4 to 10, 18 and 19",
      kind: "statute",
      checked,
    },
    {
      url: "https://laws.gov.tt/ttdll-web2/revision/download/50871?type=act",
      what: "Minimum Wages Act, Chap. 88:04, and its orders, in the government’s unofficial edition to the end of 2012: the orders for catering, shop assistants, household assistants and security, and the general order’s clause 6",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.printery.gov.tt/e-gazette/2023/Legal%20Notices/Legal%20Notice%20No.%20390%20of%202023.pdf",
      what: "Minimum Wages (Amendment) Order, 2023: it changes wages, not leave",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.printery.gov.tt/e-gazette/2026/Bills/Senate/Senate_Bill_No._8_of_2026.pdf",
      what: "The Maternity Protection (Amendment) Bill, 2026, which isn’t law: 14 days’ Paternity leave, and 14 weeks for those who adopt",
      kind: "official",
      checked,
    },
    {
      url: "https://www.ttparliament.org/publications/bills/",
      what: "Parliament’s list of Bills, December 2026: that Bill has had only its first reading",
      kind: "official",
      checked,
    },
    {
      url: "https://vacationtracker.io/leave-laws/south-america/trinidad-and-tobago/",
      what: "Vacation Tracker, 2026: no general law on Annual leave in the private sector",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    "No general law on Annual leave was found, so there’s none here. Most Workers’ comes from their contract or a collective agreement. Add what yours give.",
    "Wage orders give shop assistants, catering workers and household assistants two weeks’ Annual leave after 12 months, with 220 days worked, and 14 Working days of Sickness a year after 6 months. Give those Accounts a Policy of their own.",
    "Petrol station staff have an order of their own, from 1982, which couldn’t be found. Check it for them.",
    "The wage orders were read in an edition of 2012. The Minimum Wages Order of 2014, which replaced the general one, couldn’t be opened, so check that it still keeps them, and whether it gives any leave itself.",
    "Paid time off for appointments before the birth isn’t in this Policy (s.7).",
    "No law was found on leave for a father, a death or a marriage. A Bill to give fathers 14 days, and those who adopt 14 weeks, was before the Senate in 2026 and wasn’t law.",
  ],
  forEachWorker: [
    "Can’t return because she or her baby is ill: add up to 12 weeks to her Maternity leave with an Adjustment that also makes its Window close later. She needs a medical certificate (s.10).",
    "Puts off her return for another reason: add up to 4 weeks, unpaid, to her Maternity leave with an Adjustment that also makes its Window close later. She gives written notice 10 Working days before (s.10).",
    "Is a household assistant, a shop assistant or a catering worker: she can’t be made to return sooner than 7 weeks after the birth. If the baby comes late, add any days she’s short of with an Adjustment to her Maternity leave.",
  ],
};
