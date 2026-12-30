import type { CountryTemplate } from "../template.ts";

const checked = "2026-12-28";

/**
 * A day for five years, a second at eight and another every four after
 * that, with no most, to the last a Step may be at.
 */
const extraDays = [
  { months: 60, allowance: 21 },
  ...Array.from({ length: 11 }, (_, index) => ({
    months: (8 + index * 4) * 12,
    allowance: 22 + index,
  })),
];

export const uruguay: CountryTemplate = {
  country: "UY",
  version: 2,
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
          dayCount: { days: "exceptHolidaysAndRestDay", restDay: 7 },
          allowance: 20,
          steps: { countFrom: "reachedIn", list: extraDays },
          accrual: "monthly",
          canBeTaken: "nextYear",
          waitingPeriod: "none",
          carryOver: {
            tiers: [{ cap: "unlimited", expiryMonths: null }],
            deficitCarries: true,
            protectedBy: [],
          },
          schedulingRules: [
            {
              kind: "requirement",
              id: "ten-days",
              length: { amount: 10, unit: "days" },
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
          allowance: 14,
          allowanceForSeveral: 18,
          window: { opensWeeksBefore: 6, closes: { count: 18, unit: "weeks" } },
          mostBlocks: 1,
        },
      },
      paternity: {
        approval: true,
        backdating: "unlimited",
        counting: {
          per: "arrival",
          unit: "calendarDays",
          allowance: 20,
          allowanceForSeveral: 33,
          window: { opensWeeksBefore: 0, closes: { count: 2, unit: "months" } },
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
      "Earned in one calendar year, due in the next, and never lost. Leave before then needs the labour inspectorate’s authorisation, on a written agreement: Time warns, and an Approver can still approve it. Every day counts but Sundays and Holidays: a decree says that Saturdays do, even for someone who doesn’t work them. Leave is taken in one go, or in two parts of at least 10 days by collective agreement.",
    sickness:
      "Recorded and not counted: social security’s benefit has a limit for each illness, not each year.",
    maternity:
      "6 weeks before the due date and 8 after the birth, and up to 18 in all for twins.",
    paternity:
      "The day of the birth and the next 2 from the employer, then 17 from social security. For twins it’s 30 after the employer’s 3, so 33 in all.",
    bereavement: "For a parent, child, spouse, partner, brother or sister.",
    marriage:
      "One of the 3 must be the wedding day. The law says only “días”: they’re Working days here.",
  },
  sources: [
    {
      url: "https://www.impo.com.uy/bases/leyes/12590-1958",
      what: "Ley 12.590: arts. 1 to 9 and 15, on annual leave",
      kind: "statute",
      checked: "2026-12-30",
    },
    {
      url: "https://www.impo.com.uy/bases/decretos/497-1978",
      what: "Decreto 497/978: Saturdays count",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.gub.uy/ministerio-trabajo-seguridad-social/politicas-y-gestion/derecho-reglamentacion-laboral/derecho-laboral-uruguayo/regimen-licencia",
      what: "Ministry of Labour: days for service at 5, 8 and 12 years, with an example, leave earned one year and taken the next, and paternity leave from 2026",
      kind: "official",
      checked: "2026-12-30",
    },
    {
      url: "https://www.gub.uy/ministerio-trabajo-seguridad-social/institucional/normativa/resolucion-n-55020-autorizacion-adelanto-licencia-covid-19",
      what: "Ministry of Labour, Resolución 55/020 of 2020: leave in advance is authorised by exception",
      kind: "official",
      checked: "2026-12-30",
    },
    {
      url: "https://www.gub.uy/ministerio-trabajo-seguridad-social/institucional/preguntas-frecuentes/materia-laboral",
      what: "Ministry of Labour: 1.66 days a month",
      kind: "official",
      checked,
    },
    {
      url: "https://www.impo.com.uy/bases/leyes/18345-2008",
      what: "Ley 18.345: arts. 5 to 7, on a birth, a marriage and a death",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.impo.com.uy/bases/leyes/19161-2013",
      what: "Ley 19.161, as amended: arts. 2 to 8, on maternity and paternity",
      kind: "statute",
      checked,
    },
    {
      url: "https://www.bps.gub.uy/8958/licencia-por-paternidad.html",
      what: "BPS: paternity leave, and the 30 days for twins or a premature baby",
      kind: "official",
      checked: "2026-12-29",
    },
    {
      url: "https://www.bps.gub.uy/4774/subsidio-por-enfermedad.html",
      what: "BPS: sickness benefit",
      kind: "official",
      checked,
    },
  ],
  cannotHold: [
    "Leave to study, to care for a child with a disability and for medical tests isn’t in this Policy.",
    "Collective agreements by sector often give more. None was checked.",
  ],
  forEachWorker: [
    "Was employed before Time was in use: add the Annual leave of earlier years they haven’t taken to this Leave year with an Adjustment.",
    "Has a baby of 1.5 kg or less: add 4 weeks to their Maternity leave with an Adjustment. The father has 33 days’ Paternity leave, so add 13.",
    "Has a premature baby, or one whose life is at risk: see arts. 2 bis and 3 of Ley 19.161, by which the mother’s leave can last until the baby is six months old. Add the time to her Maternity leave with an Adjustment that also makes its Window close later, and 13 days to the father’s Paternity leave.",
    "Has their baby after the due date: add the days it was late, in whole weeks, to their Maternity leave with an Adjustment.",
  ],
};
