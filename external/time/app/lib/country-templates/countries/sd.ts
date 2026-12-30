import type { CountryTemplate } from "../template.ts";

const checked = "2026-12-30";

/** Sudan’s statutory minimum, by the Labour Act of 1997. */
export const sudan: CountryTemplate = {
  country: "SD",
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
          allowance: 20,
          steps: {
            countFrom: "reachedIn",
            list: [
              { months: 84, allowance: 25 },
              { months: 168, allowance: 30 },
            ],
          },
          accrual: "monthly",
          canBeTaken: "nextYear",
          waitingPeriod: "none",
          carryOver: {
            tiers: [{ cap: "unlimited", expiryMonths: 24 }],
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
          unit: "weeks",
          allowance: 8,
          allowanceForSeveral: null,
          window: { opensWeeksBefore: 4, closes: { count: 9, unit: "weeks" } },
          mostBlocks: null,
        },
      },
      paternity: "none",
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
                name: "Death of her husband",
                allowance: 133,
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
      "20 days for each year of service, 25 once 8 years are done and 30 once 15 are, due when the year is over (s.44). Holidays and days off inside it count. Each Step is a year sooner than the law’s, as it counts for the leave due when that year ends. Leave can be put off for a year after the one it falls due in, so the Carry-over lasts 2 years.",
    sickness:
      "Recorded and not counted: the law limits the pay, not the leave. After 3 months’ service it’s 3 months on full pay, 3 on half and 3 on a quarter, and then unpaid until a medical commission decides (s.47).",
    maternity:
      "4 weeks before the birth and 4 after, or 2 before and 6 after, once she has 6 months’ service (s.46). The Window also lets a widow take all 8 after it.",
    bereavement:
      "Only for a woman whose husband dies: 4 months and 10 days from his death, on full pay (s.48). 133 calendar days is the most that can be.",
  },
  sources: [
    {
      url: "https://faolex.fao.org/docs/pdf/sud222435.pdf",
      what: "Labour Act 1997 in Arabic, on the FAO’s legal database: ss.42 to 50",
      kind: "statute",
      checked,
    },
    {
      url: "https://antislaverylaw.ac.uk/wp-content/uploads/2019/08/Sudan-Labour-Code.pdf",
      what: "The same Act, the ILO’s unofficial English translation, on another site: ss.3 and 42 to 50",
      kind: "statute",
      checked,
    },
    {
      url: "https://docs.southsudanngoforum.org/sites/default/files/2016-06/01.A.1.1.%20Labour%20Act%201997-%20Sudan%20-%20OFFICIAL%20VERSION_0.pdf",
      what: "The same Act, an English translation from the Ministry of Justice, on another site: ss.42 to 50. Its s.46 says a year’s service where the Arabic says six months",
      kind: "statute",
      checked,
    },
    {
      url: "https://wageindicator.org/ar-sd/work-in-sudan/labour-law/annual-leave-and-holidays",
      what: "WageIndicator, in Arabic, updated April 2026: the same amounts of Annual leave",
      kind: "secondary",
      checked,
    },
    {
      url: "https://abdeenandco.com/employment-law-in-sudan/",
      what: "A Sudanese law firm’s guide of June 2026: the Act of 1997 still applies",
      kind: "secondary",
      checked,
    },
  ],
  cannotHold: [
    "Paid travel leave once a year, for the journey to the Worker’s original home and back, up to 10 days, isn’t here: give it a Type of its own (s.45).",
    "15 days’ paid leave for the Hajj, once in their service and after 3 years of it, isn’t here either (s.49).",
    "The Act gives 20 days for 1 to 3 years’ service and 25 from 8 years, and says nothing of the years between. Here they stay at 20.",
    "Someone who leaves has a share of the year they’re in (s.44). In the eighth and the fifteenth years, that share is of the higher amount, a little more than the law asks.",
    "Sick leave on reduced pay starts only once their ordinary leave is used up (s.47). Time doesn’t check this.",
    "The law names no leave for fathers, for a marriage or for any other death.",
    "The law firm’s guide says the Act has been amended several times, without saying how, and gives 12 weeks’ maternity leave, which no copy of the Act read does. No amendment to these amounts was found. Ask counsel in Sudan.",
    "Domestic servants, casual workers, most farm workers, the employer’s family and state employees with rules of their own aren’t under this Act (s.3).",
  ],
  forEachWorker: [
    "Loses her husband while pregnant: her leave lasts until the birth, and then she has 8 weeks’ Maternity leave from that day. Add any days past 133 to her Bereavement leave with an Adjustment.",
    "Gives birth later than expected: she keeps the 4 or 6 weeks after it. Add any days she’s short of with an Adjustment to her Maternity leave.",
    "Is still ill from the pregnancy or birth when her Maternity leave ends, by a doctor’s certificate: record it as Sickness.",
    "Has less than 6 months’ service when she gives birth: the law doesn’t give Maternity leave yet, though Time shows it.",
  ],
};
