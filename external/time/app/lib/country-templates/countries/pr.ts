import type { CountryTemplate } from "../template.ts";

const checked = "2026-12-30";

/** Puerto Rico’s own statutory minimum, beside which the FMLA applies too. */
export const puertoRico: CountryTemplate = {
  country: "PR",
  version: 1,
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
          unit: "days",
          allowance: 6,
          steps: {
            countFrom: "reachedIn",
            list: [
              { months: 12, allowance: 9 },
              { months: 60, allowance: 12 },
              { months: 180, allowance: 15 },
            ],
          },
          proRate: false,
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
        counting: {
          per: "leaveYear",
          unit: "days",
          allowance: 12,
          proRate: false,
          accrual: "monthly",
          waitingPeriod: "none",
          carryOver: {
            // The law keeps 15 days from one calendar year to the next. The
            // 11 more are the most earned since 1 January when a Leave year
            // ends, and last until 31 December.
            tiers: [
              { cap: 11, expiryMonths: 11 },
              { cap: 15, expiryMonths: null },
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
          allowance: 56,
          allowanceForSeveral: null,
          window: { opensWeeksBefore: 6, closes: { count: 20, unit: "weeks" } },
          mostBlocks: null,
        },
      },
      paternity: "none",
      bereavement: "none",
      marriage: "none",
    },
  },
  about: {
    annual:
      "Half a day a month in the first year of service, three quarters until five years, a day until 15 and a day and a quarter after that (Act 180, art. 4). A Worker can ask for it once it has built up for a year, and is paid for all of it on leaving. At least 5 Working days in a row are to be taken each year.",
    sickness:
      "A day for each month worked, to use as soon as it’s earned (Act 180, art. 4). Up to 5 of the days may go on caring for a sick child, spouse or parent, if 5 are left and the employer has more than 15 employees.",
    maternity:
      "4 weeks before the birth and 4 after, or as little as 1 before and up to 7 after with a doctor’s certificate (Act 3, s.2). The same 8 weeks go to a woman who adopts a child of 5 or younger who isn’t at school, from the day the child arrives. The Window opens 2 weeks sooner, for a baby who comes late.",
  },
  sources: [
    {
      url: "https://trabajo.pr.gov/docs/Libreria_Laboral/Leyes/Ley%20180-1998,%20Ley%20de%20Vacaciones%20y%20Licencia%20por%20Enfermedad%20de%20Puerto%20Rico.pdf",
      what: "Act 180-1998, in the Department of Labor’s unofficial consolidation of December 2023, in Spanish: arts. 3, 4 and 6",
      kind: "statute",
      checked,
    },
    {
      url: "https://trabajo.pr.gov/docs/Libreria_Laboral/Leyes/Ley%203-1942,%20Ley%20de%20Protecci%C3%B3n%20a%20las%20Madres%20Obreras.pdf",
      what: "Act 3-1942, in the Department of Labor’s unofficial consolidation of August 2020, in Spanish: s.2, on maternity leave",
      kind: "statute",
      checked,
    },
    {
      url: "https://trabajo.pr.gov/docs/Libreria_Laboral/Guias/Gu%C3%ADas%20para%20la%20Interpretaci%C3%B3n%20de%20la%20Legislaci%C3%B3n%20Laboral%20de%20Puerto%20Rico.pdf",
      what: "Department of Labor, guidelines of 2019: how leave is earned, taken and kept, who keeps the older rates, and the industry orders",
      kind: "official",
      checked,
    },
    {
      url: "https://www.jacksonlewis.com/insights/first-circuit-affirms-decision-strike-down-amendments-puerto-rico-2017-employment-law-reform",
      what: "Jackson Lewis: Act 41-2022 void from the start, upheld on appeal in August 2023",
      kind: "secondary",
      checked,
    },
    {
      url: "https://camarapr.org/wp-content/uploads/PP-Legislacion-Labora-fe-2026.pdf",
      what: "Puerto Rico Chamber of Commerce, labour law slides of February 2026: the rates of 2017 still in use, and the special leaves",
      kind: "secondary",
      checked,
    },
    {
      url: "https://senado.pr.gov/document_vault/medidas_legislativas/ps1191-26.pdf",
      what: "Senate Bill 1191 of April 2026, a bill only: says private-sector fathers who adopt have no leave",
      kind: "official",
      checked,
    },
    {
      url: "https://www.metro.pr/noticias/2025/06/12/padres-del-sector-privado-siguen-sin-derecho-a-licencia-de-paternidad/",
      what: "Metro, June 2025: no paternity leave in the private sector",
      kind: "secondary",
      checked,
    },
    {
      url: "https://trabajo.pr.gov/sinot.asp",
      what: "Department of Labor: disability insurance pays for up to 26 weeks in any 52",
      kind: "official",
      checked,
    },
    {
      url: "https://www.law.cornell.edu/cfr/text/29/825.102",
      what: "29 CFR 825.102: the FMLA covers the territories",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.law.cornell.edu/uscode/text/29/2612",
      what: "FMLA, 29 USC 2612: 12 weeks in 12 months",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.law.cornell.edu/uscode/text/29/2611",
      what: "FMLA, 29 USC 2611: who is eligible",
      kind: "statute",
      checked,
    },
  ],
  cannotHold: [
    "The FMLA, a federal law, applies in Puerto Rico too: 12 unpaid weeks in any 12 months for a serious illness, a birth and family care together. It isn’t in this Policy, which holds only Puerto Rico’s own law. The template for the United States gives everyone those 12 weeks for Sickness, Maternity leave and Paternity leave.",
    "Leave is earned only in a month with at least 130 hours worked. Here every month earns it, whatever the hours.",
    "An employer resident in Puerto Rico with 12 employees or fewer owes those hired since 26 January 2017 half a day of Annual leave a month at any length of service, so 6 days a year. Give its Account a Policy of its own. In it, someone hired before that date still needs 15 days, so add 9 with a Yearly addition, not 3.",
    "Act 180 doesn’t cover executives, administrators and professionals, as its rules define them, and a few older industry orders set lower rates. Here everyone has the leave.",
    "The law says that leave can’t be asked for until it has built up for a year. That’s read here as true of every year’s leave. If you read it as only the first year’s, let Annual leave be taken as it’s earned.",
    "By agreement, up to two years of Annual leave may build up. The employer then has to give it all, and pay double for what’s over. Here it carries over for good.",
    "By law, up to 15 unused days of Sickness pass into each calendar year. Leave years here start on the Start date, so up to 11 more carry over for 11 months, and nobody has less than the law gives.",
    "Puerto Rico’s own law gives fathers in the private sector no leave, and none was found for a death or a marriage.",
    "Up to 15 unpaid days a year after domestic violence, sexual assault, stalking and the like aren’t here. Nor is leave for jury service, a witness, the military or sport, or an hour a day to feed a baby.",
    "The copy read of the maternity law is from August 2020. The search for later changes found only bills.",
  ],
  forEachWorker: [
    "Has worked for the same employer since before 26 January 2017: the law keeps them at 15 days a year. Add 3 days of Annual leave with a Yearly addition. Its last Leave year is the one before the Policy gives 15 days itself.",
    "Is covered by the FMLA, with 12 months’ service, 1,250 hours in the last 12 months and 50 employees within 75 miles: record its leave, up to 12 weeks in any 12 months, under a Type of its own.",
    "Can’t work because of complications after the birth: add up to 84 days to their Maternity leave with an Adjustment. Those days are unpaid.",
    "Has their baby after the due date: add the days it was late to their Maternity leave with an Adjustment.",
    "Adopts a child of 6 or older: the law gives up to 5 weeks. Take 21 days off their Maternity leave with an Adjustment.",
    "Has cancer or another illness on the public health plan’s special list, a year’s service and no Sickness left: the law gives up to 6 more paid days each calendar year. Record them under a Type of its own.",
    "Has, or may have, the disease behind a declared state of emergency, and no leave left: add up to 5 days of Sickness with an Adjustment.",
  ],
};
