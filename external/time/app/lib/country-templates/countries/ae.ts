import type { CountryTemplate } from "../template.ts";

/** The day each source here was opened. */
const checked = "2026-12-28";

/** The United Arab Emirates’ statutory minimum for private employers, outside the DIFC and ADGM. */
export const unitedArabEmirates: CountryTemplate = {
  country: "AE",
  version: 1,
  lawAsOf: "2027-01-01",
  grade: "fits",
  setup: {
    leaveYear: {
      from: "startDate",
      months: 0,
    },
    holidays: {
      kind: "fixed",
    },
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
          waitingPeriod: {
            length: 6,
            unit: "months",
            variant: "creditedAtEnd",
          },
          carryOver: {
            tiers: [
              {
                cap: "unlimited",
                expiryMonths: 12,
              },
            ],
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
          allowance: 90,
          proRate: false,
          wholeFirstYear: true,
          accrual: "upfront",
          waitingPeriod: "none",
          carryOver: {
            tiers: [
              {
                cap: null,
                expiryMonths: null,
              },
            ],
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
          allowance: 60,
          allowanceForSeveral: null,
          window: {
            opensWeeksBefore: 5,
            closes: {
              count: 9,
              unit: "weeks",
            },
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
          allowance: 5,
          allowanceForSeveral: null,
          window: {
            opensWeeksBefore: 0,
            closes: {
              count: 6,
              unit: "months",
            },
          },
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
                name: "Death of a partner",
                allowance: 5,
                deadline: null,
                mostBlocks: 1,
              },
              {
                name: "Death of a parent, child, brother, sister, grandparent or grandchild",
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
      "Weekly rest days and Holidays inside it use it too. The law gives 2 days a month between 6 and 12 months’ service, and here everyone earns 2.5.",
    sickness:
      "15 days on full pay, 30 on half and 45 unpaid, after probation. Here nobody has to wait. Recorded in Working days, not pro-rated, as the law names no Unit.",
    maternity: "From up to 30 days before the due date.",
    paternity: "The law’s parental leave, for each parent.",
    bereavement:
      "From the death. The law names no Unit, so they’re Working days here.",
  },
  sources: [
    {
      url: "https://u.ae/en/information-and-services/jobs/Sector-of-employment/employment-in-the-private-sector/Types-of-leaves",
      what: "The government’s portal, updated on 23 December 2026: every kind of leave, and Holidays inside annual leave",
      kind: "official",
      checked,
    },
    {
      url: "https://gulfnews.com/uae/government/uae-amends-labour-law-introduces-fines-of-up-to-dh1-million-for-fictitious-establishments-1.500787091",
      what: "The change of December 2026, which lets the Cabinet add to maternity leave",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    "The DIFC and ADGM have employment laws of their own, with leave in working days. They weren’t opened, so don’t use this for Workers there: they need Policies of their own.",
    "That weekly rest days inside annual leave count comes from press guidance. The portal says it only of public holidays.",
    "The Cabinet may now add to maternity leave. No decision on how much was found by 28 December 2026.",
    "The law gives the year’s Sickness whole. Time cuts it to a share for someone who leaves part-way through a Leave year.",
  ],
  forEachWorker: [
    "Becomes a mother: she has the 5 days of parental leave too. Record them as Paternity leave.",
    "Is ill because of the birth: add up to 45 days, unpaid, to their Maternity leave with an Adjustment that also makes its Window close later.",
    "Has a sick or disabled baby: add 30 days to their Maternity leave with an Adjustment that also makes its Window close later, and 30 more unpaid if they ask.",
    "Studies at a school or university in the country, with 2 years’ service: the law gives 10 working days a year for exams. Record it under a Type of its own.",
    "Goes on Hajj: the law gives up to 30 days, unpaid, once. Record it under a Type of its own.",
    "Leaves part-way through a Leave year: give them the whole of that year’s Sickness, not a share, with an Adjustment.",
  ],
};
