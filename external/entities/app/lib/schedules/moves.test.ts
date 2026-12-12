import { describe, expect, it } from "vitest";

import { movedInWords, movesOf, type ExplainedSchedule } from "./moves";
import type { CountryYear } from "./schedule";

// Fri 2027-03-26 is "Good Friday" in this invented calendar; Sat 27 and
// Sun 28 are outside GB's Working week.
const schedule: ExplainedSchedule = {
  dates: [
    // Funding: Legal entity and Payroll provider; moved Fri 26 → Thu 25.
    { gapAlone: "2027-03-26", landed: "2027-03-25" },
    // Pay date: Legal entity; moved Sun 28 → Thu 25.
    { gapAlone: "2027-03-28", landed: "2027-03-25" },
    // Payslips: didn't move.
    { gapAlone: "2027-03-29", landed: "2027-03-29" },
  ],
  keeps: [["legalEntity", "payrollProvider"], ["legalEntity"], ["account"]],
  inputs: {
    parties: {
      legalEntity: { id: "le", country: "GB", region: "GB-SCT" },
      account: { id: "ac", country: "GB", region: null },
      payrollProvider: { id: "pp", country: "IE", region: null },
    },
    workingWeeks: [
      { country: "GB", days: [1, 2, 3, 4, 5] },
      { country: "IE", days: [1, 2, 3, 4, 5] },
    ],
  },
};

const countryYears: CountryYear[] = [
  {
    country: "GB",
    year: 2027,
    holidays: [
      { name: "Good Friday", date: "2027-03-26", regions: [] },
      { name: "Spring Day", date: "2027-03-26", regions: ["GB-SCT"] },
      { name: "Welsh Day", date: "2027-03-26", regions: ["GB-WLS"] },
    ],
  },
  {
    country: "IE",
    year: 2027,
    holidays: [{ name: "Good Friday", date: "2027-03-26", regions: [] }],
  },
];

describe("movesOf", () => {
  it("says why each moved date's gap-alone day wasn't working, for the Parties its Milestone keeps", () => {
    expect(movesOf(schedule, countryYears)).toEqual([
      [
        {
          kind: "holiday",
          name: "Good Friday",
          party: "legalEntity",
          partyName: "Legal entity",
          place: "GB",
        },
        {
          kind: "holiday",
          name: "Spring Day",
          party: "legalEntity",
          partyName: "Legal entity",
          place: "GB-SCT",
        },
        {
          kind: "holiday",
          name: "Good Friday",
          party: "payrollProvider",
          partyName: "Payroll provider",
          place: "IE",
        },
      ],
      [
        {
          kind: "outside-working-week",
          party: "legalEntity",
          partyName: "Legal entity",
          country: "GB",
        },
      ],
      [],
    ]);
  });

  it("gives no reason where the Copy no longer holds one", () => {
    expect(movesOf(schedule, [])[0]).toEqual([]);
  });

  it("follows the Working weeks the Schedule was built with", () => {
    const sundays: ExplainedSchedule = {
      ...schedule,
      inputs: {
        ...schedule.inputs,
        workingWeeks: [{ country: "GB", days: [1, 2, 3, 4, 5, 6, 7] }],
      },
    };

    expect(movesOf(sundays, countryYears)[1]).toEqual([]);
  });

  it("names the Operations team by its name now, should it be given", () => {
    // Approval: the Operations team, in Scotland; moved Fri 26 → Thu 25.
    const operated: ExplainedSchedule = {
      dates: [{ gapAlone: "2027-03-26", landed: "2027-03-25" }],
      keeps: [["operationsTeam"]],
      inputs: {
        parties: {
          operationsTeam: { id: "ot", country: "GB", region: "GB-SCT" },
        },
        workingWeeks: [{ country: "GB", days: [1, 2, 3, 4, 5] }],
      },
      operationsTeamName: "Scotland Payroll Team",
    };

    expect(movesOf(operated, countryYears)).toEqual([
      [
        {
          kind: "holiday",
          name: "Good Friday",
          party: "operationsTeam",
          partyName: "Scotland Payroll Team",
          place: "GB",
        },
        {
          kind: "holiday",
          name: "Spring Day",
          party: "operationsTeam",
          partyName: "Scotland Payroll Team",
          place: "GB-SCT",
        },
      ],
    ]);
  });
});

describe("movesOf, with Closures and Worked Holidays", () => {
  // Thu 24 Dec 2027 is a Closure of the Legal Entity's, unnamed one of
  // the Payroll provider's; Fri 26 Mar 2027 is Good Friday, which the
  // Legal Entity works.
  const closed: ExplainedSchedule = {
    dates: [
      { gapAlone: "2027-12-24", landed: "2027-12-23" },
      { gapAlone: "2027-03-26", landed: "2027-03-25" },
    ],
    keeps: [
      ["legalEntity", "payrollProvider"],
      ["legalEntity", "account"],
    ],
    inputs: {
      parties: {
        legalEntity: {
          id: "le",
          country: "GB",
          region: null,
          closures: [{ date: "2027-12-24", name: "Christmas Eve" }],
          workedHolidays: ["2027-03-26"],
        },
        account: { id: "ac", country: "GB", region: null },
        payrollProvider: {
          id: "pp",
          country: "IE",
          region: null,
          closures: [{ date: "2027-12-24", name: null }],
        },
      },
      workingWeeks: [{ country: "GB", days: [1, 2, 3, 4, 5] }],
    },
  };

  it("names each Closure and its Party, from the Schedule's own copy", () => {
    expect(movesOf(closed, countryYears)[0]).toEqual([
      {
        kind: "closure",
        name: "Christmas Eve",
        party: "legalEntity",
        partyName: "Legal entity",
      },
      {
        kind: "closure",
        name: null,
        party: "payrollProvider",
        partyName: "Payroll provider",
      },
    ]);
  });

  it("explains a Closure's move with no Copy of Holidays at all", () => {
    expect(movesOf(closed, [])[0]).toHaveLength(2);
  });

  it("gives no Holiday a Party works as a reason for it", () => {
    expect(movesOf(closed, countryYears)[1]).toEqual([
      {
        kind: "holiday",
        name: "Good Friday",
        party: "account",
        partyName: "Account",
        place: "GB",
      },
    ]);
  });
});

describe("movedInWords", () => {
  it("says where its gap alone put it and the Holiday, whose, and where", () => {
    expect(
      movedInWords("2027-03-26", [
        {
          kind: "holiday",
          name: "Good Friday",
          party: "legalEntity",
          place: "GB",
        },
      ]),
    ).toBe("Moved from Fri 26 Mar (Good Friday: Legal entity, GB)");
  });

  it("names a Region's Holiday by its Region, and each Party that keeps one once", () => {
    expect(
      movedInWords("2027-03-26", [
        {
          kind: "holiday",
          name: "Good Friday",
          party: "legalEntity",
          place: "GB",
        },
        {
          kind: "holiday",
          name: "Spring Day",
          party: "legalEntity",
          place: "GB-SCT",
        },
        {
          kind: "holiday",
          name: "Good Friday",
          party: "payrollProvider",
          place: "GB",
        },
      ]),
    ).toBe(
      "Moved from Fri 26 Mar (Good Friday: Legal entity and Payroll provider, GB; Spring Day: Legal entity, GB-SCT)",
    );
  });

  it("names the Operations team by its name, with the other Parties", () => {
    expect(
      movedInWords("2027-03-26", [
        {
          kind: "holiday",
          name: "Good Friday",
          party: "legalEntity",
          place: "GB",
        },
        {
          kind: "holiday",
          name: "Good Friday",
          party: "operationsTeam",
          partyName: "UK Payroll Team",
          place: "GB",
        },
      ]),
    ).toBe(
      "Moved from Fri 26 Mar (Good Friday: Legal entity and UK Payroll Team, GB)",
    );
  });

  it("names the Operations team by its role without its name", () => {
    expect(
      movedInWords("2027-03-27", [
        {
          kind: "outside-working-week",
          party: "operationsTeam",
          country: "GB",
        },
      ]),
    ).toBe("Moved from Sat 27 Mar (Saturday: Operations team, GB)");
  });

  it("names a day outside the Working week by its weekday", () => {
    expect(
      movedInWords("2027-03-27", [
        { kind: "outside-working-week", party: "legalEntity", country: "GB" },
        { kind: "outside-working-week", party: "account", country: "GB" },
      ]),
    ).toBe("Moved from Sat 27 Mar (Saturday: Legal entity and Account, GB)");
  });

  it("names a Closure, by its name should it have one, with whose it is", () => {
    expect(
      movedInWords("2027-12-24", [
        { kind: "closure", name: "Christmas Eve", party: "legalEntity" },
        { kind: "closure", name: "Christmas Eve", party: "payrollProvider" },
        { kind: "closure", name: null, party: "account" },
        {
          kind: "holiday",
          name: "Christmas Eve",
          party: "operationsTeam",
          partyName: "UK Payroll Team",
          place: "GB",
        },
      ]),
    ).toBe(
      "Moved from Fri 24 Dec (Closure, Christmas Eve: Legal entity and Payroll provider; Closure: Account; Christmas Eve: UK Payroll Team, GB)",
    );
  });

  it("says only where it moved from when there's no reason now", () => {
    expect(movedInWords("2027-03-26", [])).toBe("Moved from Fri 26 Mar");
  });
});
