import type { CountryTemplate } from "../template.ts";

const checked = "2026-12-28";

export const ukraine: CountryTemplate = {
  country: "UA",
  version: 3,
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
          unit: "calendarDays",
          dayCount: { days: "exceptHolidays" },
          allowance: 24,
          wholeFirstYear: false,
          accrual: "upfront",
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
          schedulingRules: [
            {
              kind: "requirement",
              id: "two-weeks",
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
          unit: "calendarDays",
          allowance: 126,
          allowanceForSeveral: 140,
          window: {
            opensWeeksBefore: 10,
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
          unit: "calendarDays",
          allowance: 14,
          allowanceForSeveral: null,
          window: { opensWeeksBefore: 0, closes: { count: 15, unit: "weeks" } },
          mostBlocks: 1,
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
                name: "Death of a spouse, parent, child, brother or sister",
                allowance: 7,
                deadline: null,
                mostBlocks: null,
              },
              {
                name: "Death of another relative",
                allowance: 3,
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
          gives: { allowance: 10, deadline: null, mostBlocks: null },
        },
      },
    },
  },
  about: {
    annual:
      "The peacetime rule: Holidays aren’t counted. Under martial law they are, and leave may be held to 24 days, so this is never less. Unused days are kept for good.",
    sickness:
      "Recorded and not counted. No limit on the days off was confirmed.",
    maternity:
      "70 days before the birth and 56 after, 70 after for more than one child, given in full whatever the date of the birth.",
    paternity: "Once, in one go, however many children are born.",
    bereavement: "Unpaid, with the time to travel there and back on top.",
    marriage: "Up to 10 days, unpaid.",
  },
  sources: [
    {
      url: "https://kodeksy.com.ua/pro_vidpustki/statja-5.htm",
      what: "Law on Leave: art 5, Holidays not counted",
      kind: "statute",
      checked,
    },
    {
      url: "https://kodeksy.com.ua/pro_vidpustki/statja-6.htm",
      what: "Law on Leave: art 6, 24 days, and more for some Workers",
      kind: "statute",
      checked,
    },
    {
      url: "https://kodeksy.com.ua/pro_vidpustki/statja-10.htm",
      what: "Law on Leave: art 10, the whole leave after 6 months",
      kind: "statute",
      checked,
    },
    {
      url: "https://kodeksy.com.ua/pro_vidpustki/statja-11.htm",
      what: "Law on Leave: art 11, leave moved to another time",
      kind: "statute",
      checked,
    },
    {
      url: "https://kodeksy.com.ua/pro_vidpustki/statja-12.htm",
      what: "Law on Leave: art 12, one part of 14 days",
      kind: "statute",
      checked,
    },
    {
      url: "https://kodeksy.com.ua/pro_vidpustki/statja-17.htm",
      what: "Law on Leave: art 17, maternity",
      kind: "statute",
      checked,
    },
    {
      url: "https://kodeksy.com.ua/pro_vidpustki/statja-19.htm",
      what: "Law on Leave: art 19, extra leave for parents",
      kind: "statute",
      checked,
    },
    {
      url: "https://kodeksy.com.ua/pro_vidpustki/statja-24.htm",
      what: "Law on Leave: art 24, compensation for unused leave on dismissal",
      kind: "statute",
      checked: "2026-12-31",
    },
    {
      url: "https://kodeksy.com.ua/pro_vidpustki/statja-25.htm",
      what: "Law on Leave: art 25, unpaid leave the employer must give",
      kind: "statute",
      checked,
    },
    {
      url: "https://kodeksy.com.ua/kodeks_zakoniv_pro_pratsyu_ukraini/statja-78-1.htm",
      what: "Labour Code: art 78-1",
      kind: "statute",
      checked,
    },
    {
      url: "https://court.gov.ua/storage/portal/supreme/prezentacii_2025/Reguluvanna_trydovuh_vidnosun_.pdf",
      what: "Supreme Court: Holidays count under martial law",
      kind: "official",
      checked,
    },
    {
      url: "https://news.dtkt.ua/labor/labor-relations/111280-vidpustki-pid-cas-vojennogo-stanu-shho-zminilo-risennia-konstituciinogo-sudu-ukrayini-z-19-travnia-2026-roku",
      what: "The Constitutional Court’s decision of 19 May 2026",
      kind: "secondary",
      checked,
    },
    {
      url: "https://kodeksy.com.ua/articles/nadannia-vidpustky-pry-narodzhenni-dytyny-batku-chy-inshym-rodycham.html",
      what: "Leave on the birth of a child",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    "Whether martial law is in force on 1 January 2027 wasn’t confirmed. If it is, the law asks for less than this.",
    "Extra leave for parents, 10 days a year and 17 at most, isn’t in this Policy. Give it a Type of its own.",
    "Some Workers, such as those under 18 and disabled Workers, may take leave before 6 months’ work. Time warns, and an approver can still approve it.",
    "A husband’s further 14 unpaid days after the birth aren’t in this Policy.",
  ],
  forEachWorker: [
    "Has a disability: add 6 days of Annual leave for group I or II, or 2 for group III, with a Yearly addition.",
    "Is under 18: add 7 days of Annual leave with a Yearly addition. Its last Leave year is the one in which they turn 18.",
    "Has two or more children under 15, a disabled child, or brings up a child alone: record their extra leave under a Type of its own.",
    "Has complications at the birth of one child: add 14 days to their Maternity leave with an Adjustment.",
    "Travels to a relative’s funeral: add the days there and back to their Bereavement leave with an Adjustment.",
  ],
};
