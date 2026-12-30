import type { CountryTemplate } from "../template.ts";

const checked = "2026-12-30";

/** Algeria’s statutory minimum, by Law 90-11 and Law 25-08. */
export const algeria: CountryTemplate = {
  country: "DZ",
  version: 1,
  lawAsOf: "2027-01-01",
  grade: "fits",
  setup: {
    leaveYear: { day: 1, month: 7 },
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
          canBeTaken: "nextYear",
          waitingPeriod: "none",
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
          unit: "calendarDays",
          allowance: 150,
          allowanceForSeveral: null,
          window: { opensWeeksBefore: 6, closes: { count: 22, unit: "weeks" } },
          mostBlocks: 1,
        },
      },
      paternity: {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "arrival",
          unit: "days",
          allowance: 3,
          allowanceForSeveral: null,
          window: { opensWeeksBefore: 0, closes: { count: 3, unit: "months" } },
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
      "2.5 calendar days for each month of work from 1 July to 30 June, 30 at most (arts. 40 and 41). The leave rests on that year’s work, so it’s taken once the year is over. The law doesn’t forbid it sooner, and the employer sets the dates (art. 51): someone who allows it can set it to be taken as it’s earned.",
    sickness:
      "Recorded and not counted: the labour law sets no limit on sick leave, only what it earns in Annual leave (arts. 46, 47 and 64).",
    maternity:
      "150 days in a row, from 42 days before the due date at the earliest (Law 25-08). An early birth doesn’t shorten them.",
    paternity:
      "3 working days when the Worker’s child is born (art. 54). The law doesn’t say by when, so the Window here is a wide one.",
    bereavement:
      "For a spouse, or a parent, grandparent, child, grandchild or sibling of the Worker or their spouse (art. 54).",
    marriage:
      "For the Worker’s own marriage, or that of their child or grandchild (art. 54).",
  },
  sources: [
    {
      url: "https://www.wipo.int/wipolex/edocs/lexdocs/laws/fr/dz/dz039fr.html",
      what: "Law 90-11 on labour relations, in French, as amended up to 1997, on WIPO Lex: arts. 4, 33 to 56 and 64",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.joradp.dz/FTP/JO-FRANCAIS/2025/F2025047.pdf",
      what: "Law 25-08, the Official Gazette of 22 July 2025, in French: maternity, arts. 28 and 29 of Law 83-11",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.joradp.dz/FTP/JO-FRANCAIS/2022/F2022049.pdf",
      what: "Law 22-16, the Official Gazette of July 2022, in French: adds unpaid leave to start a business to Law 90-11",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.algerie360.com/conges-exceptionnels-algerie-mariage-naissance-deces-hadj/",
      what: "Guide: 3 working days for each family event, and 30 days of Annual leave, still the law",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    "The text of Law 90-11 that was read has its changes up to 1997. The only later one found that touches leave is Law 22-16.",
    "The law doesn’t say what becomes of Annual leave that isn’t taken, only that nobody can give it up (art. 39). Here it carries over for good.",
    "A long illness earns at most a month of Annual leave, however long it lasts (art. 47). Here it goes on earning.",
    "3 working days for a son’s circumcision, one paid absence for a pilgrimage, with no number of days, and time off for exams aren’t here: give them a Type of their own (art. 54).",
    "Some jobs may have rules of their own by decree: company heads, crews of ships and planes, home workers, journalists, artists, sales representatives, professional athletes and domestic staff (art. 4).",
    "Up to a year’s unpaid leave to start a business, once, isn’t here either (arts. 56 bis and 56 bis 1).",
  ],
  forEachWorker: [
    "Works in one of the southern wilayas: the law gives at least 10 days more, and the collective agreement says how (art. 42). Add 10 days of Annual leave with a Yearly addition, or more if the agreement does.",
    "Works in a very hard or dangerous job: the collective agreement may give more (art. 45). Add its days of Annual leave with a Yearly addition.",
    "Started partway through a month, with more than 15 working days left in it: the law counts it as a whole month (art. 44). Add what’s missing with an Adjustment.",
    "Has a baby with a disability, a birth defect or a serious illness: on a medical file, she’s due 50 days more, and then up to 165 more. Add them to her Maternity leave with an Adjustment that also makes its Window close later.",
  ],
};
