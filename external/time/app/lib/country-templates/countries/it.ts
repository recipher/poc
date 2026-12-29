import type { CountryTemplate } from "../template.ts";

/** The day each source here was opened. */
const checked = "2026-12-28";

/** Italy's statutory minimum. */
export const italy: CountryTemplate = {
  country: "IT",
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
          unit: "days",
          allowance: 20,
          proRate: true,
          scalesUp: true,
          accrual: "monthly",
          waitingPeriod: "none",
          carryOver: {
            tiers: [{ cap: "unlimited", expiryMonths: 18 }],
            deficitCarries: false,
            protectedBy: [
              { typeId: "sickness", expiryMonths: 24 },
              { typeId: "maternity", expiryMonths: 24 },
            ],
          },
          schedulingRules: [
            {
              kind: "requirement",
              id: "main-holiday",
              length: { amount: 2, unit: "weeks" },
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
          allowance: 22,
          allowanceForSeveral: null,
          window: { opensWeeksBefore: 9, closes: { count: 7, unit: "months" } },
          mostBlocks: null,
        },
      },
      paternity: {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "arrival",
          unit: "days",
          allowance: 10,
          allowanceForSeveral: 20,
          window: { opensWeeksBefore: 9, closes: { count: 5, unit: "months" } },
          mostBlocks: null,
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
          accrual: "upfront",
          waitingPeriod: "none",
          carryOver: {
            tiers: [{ cap: null, expiryMonths: null }],
            deficitCarries: false,
            protectedBy: [],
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
          gives: { allowance: 15, deadline: null, mostBlocks: 1 },
        },
      },
    },
  },
  about: {
    annual:
      "4 weeks: 2 in the year they’re earned, in a row if the Worker asks, and the rest within 18 months of its end.",
    sickness:
      "Recorded and not counted: collective agreements set how long a job is kept.",
    maternity:
      "5 months: 2 before the birth and 3 after, or up to all 5 after. The same for twins.",
    paternity:
      "10 working days, 20 with two or more babies, from 2 months before the due date.",
    bereavement:
      "3 working days a year in all, not for each death. They’re also for a grave illness of a partner or close relative.",
    marriage:
      "What collective agreements usually give. The law gave it to office staff in 1937, and its force today wasn’t confirmed.",
  },
  sources: [
    {
      url: "https://www.normattiva.it/uri-res/N2Ls?urn:nir:stato:decreto.legislativo:2003-04-08;66~art10",
      what: "D.Lgs. 66/2003, art. 10: 4 weeks’ annual leave",
      kind: "statute",
      checked,
    },
    {
      url: "https://wageindicator.org/it-it/lavoro-in-italia/diritto-del-lavoro/ferie-e-festivita",
      what: "2 weeks in the year and 2 within 18 months",
      kind: "secondary",
      checked,
    },
    {
      url: "https://www.normattiva.it/uri-res/N2Ls?urn:nir:stato:decreto.legislativo:2001-03-26;151~art16",
      what: "D.Lgs. 151/2001, art. 16: maternity leave",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.normattiva.it/uri-res/N2Ls?urn:nir:stato:decreto.legislativo:2001-03-26;151~art27bis",
      what: "D.Lgs. 151/2001, art. 27-bis: 10 or 20 days’ paternity leave",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.normattiva.it/uri-res/N2Ls?urn:nir:stato:legge:2000-03-08;53~art4",
      what: "L. 53/2000, art. 4: 3 days a year for a death or grave illness",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.randstad.it/blog-e-news/diritti-dei-lavoratori/congedo-matrimoniale/",
      what: "Marriage leave: usually 15 calendar days, by collective agreement",
      kind: "secondary",
      checked,
    },
    {
      url: "https://www.diritto.it/legittimita-della-richiesta-di-congedo-matrimoniale-cass-civ-n-91502012/",
      what: "A 2012 judgment on when the 15 days may be taken",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    "Marriage leave rests on two articles about it, as neither the 1937 decree nor an official page could be opened. Check the collective agreement.",
    "Months are given in whole weeks, rounded up: 22 for 5 months.",
    "The first 2 weeks of annual leave belong in the year itself. The Policy asks for them and lets them carry over all the same.",
    "Parental leave, and leave to care for someone with a disability, aren’t in this Policy. Give each a Type of its own.",
    "The law gives the year’s Bereavement leave whole. Time cuts it to a share for someone who leaves part-way through a Leave year.",
  ],
  forEachWorker: [
    "Has a premature baby: add the days it came early, in whole weeks, to their Maternity leave with an Adjustment.",
    "Has their baby after the due date: add the days it was late, in whole weeks, to their Maternity leave with an Adjustment.",
    "Is a mother told to stop work earlier in the pregnancy: add those weeks with an Adjustment that also makes the Window open earlier.",
    "Is covered by a collective agreement: check its marriage, bereavement and sickness terms, which often give more.",
    "Leaves part-way through a Leave year: give them the whole of that year’s Bereavement leave, not a share, with an Adjustment.",
  ],
};
