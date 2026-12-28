import type { CountryTemplate } from "../template.ts";

/** The day each source here was opened. */
const checked = "2026-12-28";

const findLaw = "https://codes.findlaw.com/ca";
const civilRights = "https://calcivilrights.ca.gov";
const regulations = "https://www.law.cornell.edu/regulations/california";

/** What California's law adds to the USA's. */
export const california: CountryTemplate = {
  country: "US",
  region: "US-CA",
  version: 1,
  lawAsOf: "2027-01-01",
  grade: "workaround",
  setup: {
    leaveYear: null,
    holidays: null,
    timesheet: null,
    entries: {
      annual: "none",
      // The law's 40 hours, or five days where that's more: in hours, only
      // someone on days of over 8 hours needs more. Given whole each year,
      // none need carry over. The 90th day itself is the first to take it.
      sickness: {
        approval: false,
        backdating: "unlimited",
        counting: {
          per: "leaveYear",
          unit: "hours",
          allowance: 40 * 60,
          proRate: false,
          wholeFirstYear: true,
          accrual: "upfront",
          waitingPeriod: {
            length: 89,
            unit: "days",
            variant: "creditedAtEnd",
          },
          carryOver: {
            tiers: [{ cap: null, expiryMonths: null }],
            deficitCarries: false,
            protectedBy: [],
          },
        },
      },
      // Four months, 17 1/3 weeks, while disabled by pregnancy, then 12 to
      // bond: 29 1/3, rounded up to whole weeks.
      maternity: {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "arrival",
          unit: "weeks",
          allowance: 30,
          allowanceForSeveral: null,
          window: { opensWeeksBefore: 40, closes: { count: 1, unit: "years" } },
          mostBlocks: null,
        },
      },
      paternity: {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "arrival",
          unit: "weeks",
          allowance: 12,
          allowanceForSeveral: null,
          window: { opensWeeksBefore: 0, closes: { count: 1, unit: "years" } },
          mostBlocks: null,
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
                name: "Death of a family member or designated person",
                allowance: 5,
                deadline: { by: "finish", count: 3, unit: "months" },
                mostBlocks: null,
              },
              {
                name: "Reproductive loss",
                allowance: 5,
                deadline: { by: "finish", count: 3, unit: "months" },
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
    sickness:
      "Paid sick leave. The law has a Worker earn an hour for every 30 worked, which Time can’t count, or lets the employer give the year’s 40 hours at once. This gives them at once, each Leave year, to use from the 90th day of employment, so with what’s to do for each Worker done, nobody has less to use than by earning it. It’s for their own health and for caring for their family.",
    maternity:
      "Up to four months while disabled by pregnancy or childbirth, which is 17⅓ weeks, then 12 weeks to bond with the child: 29⅓ together, here 30.",
    paternity:
      "12 weeks to bond with a child, by birth, adoption or fostering, for any parent who didn’t give birth. Federal law gives as much, but only from employers of 50 or more: California’s are of 5 or more.",
    bereavement:
      "A family member is a spouse, domestic partner, child, parent, brother, sister, grandparent, grandchild or parent-in-law. From 1 January 2027 it’s also a designated person, related by blood or as close as family. A reproductive loss is a miscarriage, a stillbirth, or an adoption, surrogacy or assisted reproduction that fails, the Worker’s own or their partner’s.",
  },
  sources: [
    {
      url: `${findLaw}/labor-code/lab-sect-246/`,
      what: "Labor Code 246, as of 1 January 2026: paid sick leave, how it’s earned, the 90th day, 40 hours or five days, and giving them at once",
      kind: "statute",
      checked,
    },
    {
      url: `${findLaw}/labor-code/lab-sect-246-5/`,
      what: "Labor Code 246.5, as of 1 January 2026: what paid sick leave is for",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.dir.ca.gov/dlse/paid_sick_leave.htm",
      what: "Labor Commissioner on paid sick leave: 40 hours or five days, whichever is more, long and short days, who isn’t covered, and cities’ own laws",
      kind: "official",
      checked,
    },
    {
      url: "https://www.dir.ca.gov/dlse/faq_vacation.htm",
      what: "Labor Commissioner on vacation: none is required, and none that’s earned may be lost",
      kind: "official",
      checked,
    },
    {
      url: `${findLaw}/government-code/gov-sect-12945/`,
      what: "Government Code 12945, as of 1 January 2026: pregnancy disability leave of up to four months",
      kind: "statute",
      checked,
    },
    {
      url: `${regulations}/2-CCR-11042`,
      what: "2 CCR 11042: four months is 17⅓ weeks, for each pregnancy",
      kind: "statute",
      checked,
    },
    {
      url: `${regulations}/2-CCR-11046`,
      what: "2 CCR 11046: 29⅓ weeks of pregnancy disability and bonding leave together",
      kind: "statute",
      checked,
    },
    {
      url: `${findLaw}/government-code/gov-sect-12945-2/`,
      what: "Government Code 12945.2, as of 1 January 2026, the California Family Rights Act: 12 weeks in 12 months, whom it’s for and what for",
      kind: "statute",
      checked,
    },
    {
      url: `${regulations}/2-CCR-11090`,
      what: "2 CCR 11090: how the 12 months are counted, and bonding within a year of the birth or placement",
      kind: "statute",
      checked,
    },
    {
      url: `${civilRights}/employment/pdl-bonding-guide/`,
      what: "Civil Rights Department on pregnancy and bonding leave: each parent has 12 weeks, even with one employer",
      kind: "official",
      checked,
    },
    {
      url: `${civilRights}/employment/family-care-medical-leave-guide/`,
      what: "Civil Rights Department on family care and medical leave: one 12 weeks a year for every reason",
      kind: "official",
      checked,
    },
    {
      url: `${findLaw}/government-code/gov-sect-12945-7/`,
      what: "Government Code 12945.7, as of 1 January 2026: bereavement leave",
      kind: "statute",
      checked,
    },
    {
      url: `${civilRights}/wp-content/uploads/sites/32/2023/04/Bereavement-Leave_AB-1949_FAQ_ENG.pdf`,
      what: "Civil Rights Department on bereavement leave: five days for each death, within three months",
      kind: "official",
      checked,
    },
    {
      url: "https://www.govbuddy.com/california/bills/sb-1149/",
      what: "SB 1149, chapter 679 of 2026: a designated person’s death counts for bereavement leave",
      kind: "secondary",
      checked,
    },
    {
      url: "https://www.orrick.com/en/Insights/2026/12/2027-California-Employment-Laws-Summary",
      what: "A law firm on SB 1149, from 1 January 2027, and California’s other changes for 2027",
      kind: "secondary",
      checked,
    },
    {
      url: `${civilRights}/wp-content/uploads/sites/32/2024/01/Reproductive-Loss-Leave.pdf`,
      what: "Civil Rights Department on reproductive loss leave: five days for each, 20 a year at most",
      kind: "official",
      checked,
    },
  ],
  cannotHold: [
    "The legislature’s own site couldn’t be read. The codes were read from a publisher’s copy as of 1 January 2026, and the changes since from others’ summaries. Neither the text of SB 1149 nor of the law on reproductive loss was read.",
    "Family care and medical leave: 12 weeks in 12 months for a serious illness, the Worker’s own or their family’s, from one pool with bonding leave. Time can’t share a pool between Types, so only bonding is here, and the rest is for each Worker, below. This replaces what the Country Policy says of Sickness, so any federal medical leave it gives isn’t added to these hours.",
    "Who qualifies. Family care, medical and bonding leave are for Workers with over 12 months’ service and 1,250 hours in the last 12 months. Bereavement and reproductive loss leave are for those employed 30 days. All of these and pregnancy disability leave are only for employers of 5 or more. Here everyone has them from the first day.",
    "Pregnancy disability leave lasts only while a Worker is disabled, up to four months. Here the 30 weeks are one amount, however they’re split.",
    "At most 20 days for reproductive losses in 12 months, and one designated person in 12 months. Time limits neither.",
    "Some cities require more sick leave than the state, and theirs then applies. An Account Policy for California is the place for it.",
    "California requires no Annual leave, but what a Worker earns may not be lost. If you give any, let all of it carry over: a limit on how much builds up is allowed, a date to use it by isn’t.",
    "Other leave California’s law gives, such as for jurors, victims of crime or a child’s school, wasn’t checked, so it isn’t here.",
  ],
  forEachWorker: [
    "Works days longer than 8 hours: add to their Sickness each Leave year with an Adjustment, up to five of their days, so 10 hours for someone on 10-hour days.",
    "Has a Leaving date: Time cuts their last Leave year’s Sickness to the part they’re employed for. Put the rest of the 40 hours back with an Adjustment.",
    "Is seriously ill, or cares for a family member or designated person who is: add up to 12 of their weeks to their Sickness with an Adjustment, 480 hours for someone on 40 a week, less any family care, medical or bonding leave they’ve had in the last 12 months.",
    "Takes reproductive loss leave after other leave they were on at the time: their three months start when that leave ends, so agree to days after the date Time shows.",
  ],
};
