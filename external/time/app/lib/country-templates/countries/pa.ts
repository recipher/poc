import type { CountryTemplate } from "../template.ts";

const checked = "2026-12-30";

export const panama: CountryTemplate = {
  country: "PA",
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
          unit: "calendarDays",
          dayCount: { days: "exceptHolidays" },
          allowance: 33,
          accrual: "monthly",
          waitingPeriod: {
            length: 11,
            unit: "months",
            variant: "creditedAtEnd",
          },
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
          allowance: 18,
          proRate: false,
          accrual: "monthly",
          waitingPeriod: "none",
          carryOver: {
            tiers: [{ cap: "unlimited", expiryMonths: 24 }],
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
          allowance: 98,
          allowanceForSeveral: null,
          window: { opensWeeksBefore: 8, closes: { count: 14, unit: "weeks" } },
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
          window: { opensWeeksBefore: 0, closes: { count: 2, unit: "months" } },
          mostBlocks: 1,
        },
      },
      bereavement: "none",
      marriage: "none",
    },
  },
  about: {
    annual:
      "A day for every 11 days of service: 30 after 11 months, so 33 over a whole year (art. 54). The Code doesn’t say if time on leave earns more. If it doesn’t, a Worker who takes all their leave earns about 30 a year, and this gives 3 more. Nor does it say if Holidays inside the leave count: here they don’t.",
    sickness:
      "The fund of sick leave on full pay: 12 hours for every 26 days worked, 144 a year, which is 18 days of 8 hours. What’s left of 2 years may be used in the third (art. 200).",
    maternity:
      "6 weeks before the birth and 8 after, 14 in all at least (art. 107). If the baby comes early, the rest is taken after the birth. The Window opens 2 weeks sooner, for a baby who comes late.",
    paternity:
      "3 Working days from the birth, once a year, and the same for twins. The father can’t choose to take it later, unless he’s on leave, ill or in hospital when the baby is born, so the Window is a wide one.",
  },
  sources: [
    {
      url: "https://s3-legispan.asamblea.gob.pa/legispan/NORMAS/2010/2017/LEY/Administrador%20Legispan_28285-B_2017_5_24_ASAMBLEA%20NACIONAL_27.pdf",
      what: "Law 27 of 2017 on paternity leave, the Official Gazette, on the National Assembly’s site: art. 3",
      kind: "statute",
      checked,
    },
    {
      url: "https://s3-legispan.asamblea.gob.pa/legispan/NORMAS/2010/2013/LEY/Administrador%20Legispan_27332-A_2013_7_17_ASAMBLEA%20NACIONAL_46.pdf",
      what: "Law 46 of 2013 on adoption, the Official Gazette, on the same site: arts. 66 and 67",
      kind: "statute",
      checked,
    },
    {
      url: "https://s3-legispan.asamblea.gob.pa/legispan/NORMAS/2020/2021/LEY/Administrador%20Legispan_29377-A_2021_9_16_ASAMBLEA%20NACIONAL_238.pdf",
      what: "Law 238 of 2021, the Official Gazette, on the same site: art. 4",
      kind: "statute",
      checked,
    },
    {
      url: "https://rbc.com.pa/images/Presentacion/LEY_462_SEGURIDAD_SOCIAL_QUE_DEBES_SABER.pdf",
      what: "A law firm on Law 462 of 2025: 8 weeks’ benefit for a mother who adopts",
      kind: "secondary",
      checked,
    },
    {
      url: "https://panama.justia.com/federales/codigos/codigo-de-trabajo/gdoc",
      what: "Código de Trabajo, consolidated with the changes of Ley 44 of 1995, on a legal database: arts. 46, 52 to 61, 104 to 112, 128, 199, 200 and 208",
      kind: "statute",
      checked,
    },
    {
      url: "https://revistas.up.ac.pa/index.php/vanguardiajuridica/article/download/7640/5665/17952",
      what: "A University of Panama law review of 2025, quoting Ley 27 of 2017 and Decreto Ejecutivo 83: paternity leave",
      kind: "secondary",
      checked,
    },
    {
      url: "https://chambers.com/articles/paternity-leave-for-private-company-workers-and-public-servants",
      what: "A law firm on Ley 27 of 2017: 3 Working days, paid by the employer",
      kind: "secondary",
      checked,
    },
    {
      url: "https://www.laestrella.com.pa/panama/politica/licencia-de-paternidad-podria-pasar-de-tres-a-diez-dias-con-nuevo-anteproyecto-AL15697689",
      what: "A bill to make paternity leave 10 days",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    "Leave is taken in one go. Only a collective agreement may allow two equal parts, and the Worker must agree each time (art. 56). Time doesn’t check that.",
    "Leave for at most 2 periods may be put together, by an agreement the ministry is told of, with at least 15 days taken in the first (art. 59). Time doesn’t check that, and never lets any lapse.",
    "Once the sick leave fund is used up the contract is suspended, for up to a year, and the job is kept (art. 199). Go on recording Sickness then: the Balance shows less than none.",
    "Paternity leave is given once a year. Time gives it for each Arrival.",
    "That Paternity leave is once a year, and the same for twins, comes from a law review that quotes a decree, not from its own text.",
    "If the mother dies, the father may take 15 days of the Annual leave he has already earned, and the employer can’t refuse (art. 4 of Law 238 of 2021). It adds no days.",
    "The Code names no leave for a death or a marriage.",
    "Paid part-days for the Worker’s own medical visits, and those of a child under 2, aren’t in this Policy: give them a Type of their own (art. 128).",
    "Maternity leave may be longer in jobs the government names (art. 107). None was looked for.",
  ],
  forEachWorker: [
    "Adopts a child, as the mother: she has at least 4 weeks from the day she’s told of the decision that places the child with her (art. 66 of Law 46 of 2013). It follows social security’s benefit, which a law of 2025 makes 8 weeks, so give her 8. Record it as Maternity leave, and take 42 days off with an Adjustment. A man who adopts alone may take 2 weeks out of his Annual leave.",
    "Leaves in their first 11 months: the law pays a day of Annual leave for every 11 days of service (art. 54), but Time shows none before then. Add those days with an Adjustment.",
    "Has her baby after the expected date: the 8 weeks after the birth stay whole. Add the days it was late to her Maternity leave with an Adjustment.",
    "Is ill because of the pregnancy or the birth: her leave is extended for as long as the certificate says (art. 110). Add the days to her Maternity leave with an Adjustment.",
    "Loses a pregnancy, or has a birth that isn’t viable or goes wrong: the leave is as long as the medical certificate says (art. 112). Set it with an Adjustment to her Maternity leave.",
    "Goes into hospital while on Annual leave: those days, and the illness after them, are Sickness (art. 55). Shorten the Annual leave and record them as that.",
    "Has no social insurance and has used up the sick leave fund: they may use Annual leave they’ve earned (art. 200).",
  ],
};
