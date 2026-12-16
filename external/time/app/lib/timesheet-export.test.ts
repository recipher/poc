import { describe, expect, it } from "vitest";

import {
  csvOf,
  exportRangeOf,
  exportRowsOf,
  previousMonthOf,
} from "./timesheet-export";

// A Timesheet export's rows and its CSV: one row per Stretch, and one per
// day Not worked or Missing, with the columns an inspector reads.

const worker = {
  id: "01JZ0000000000000000000000",
  name: "Íñigo Fernández",
  account: "Acme Construction",
};

/** A day of a Week sheet, as the export reads it. */
const day = (
  date: string,
  fields: Partial<Parameters<typeof exportRowsOf>[1][number]> = {},
) => ({
  date,
  stretches: [],
  notWorked: false,
  changed: false,
  employed: true,
  timeOff: [],
  expected: 480,
  ...fields,
});

describe("exportRowsOf", () => {
  it("gives one row per Stretch, with its minutes and whether it ends the next day", () => {
    expect(
      exportRowsOf(
        worker,
        [
          day("2026-06-01", {
            stretches: [
              { start: "09:00", end: "13:00" },
              { start: "13:45", end: "17:30" },
            ],
          }),
          day("2026-06-02", { stretches: [{ start: "22:00", end: "06:00" }] }),
        ],
        new Set(),
      ),
    ).toEqual([
      {
        workerName: "Íñigo Fernández",
        workerReference: worker.id,
        account: "Acme Construction",
        date: "2026-06-01",
        start: "09:00",
        end: "13:00",
        endsNextDay: false,
        minutesWorked: 240,
        dayMinutesWorked: null,
        expectedMinutes: null,
        status: "Recorded",
        timeOff: "",
        changed: false,
      },
      expect.objectContaining({
        date: "2026-06-01",
        start: "13:45",
        end: "17:30",
        minutesWorked: 225,
        status: "Recorded",
      }),
      expect.objectContaining({
        date: "2026-06-02",
        start: "22:00",
        end: "06:00",
        endsNextDay: true,
        minutesWorked: 480,
      }),
    ]);
  });

  it("gives one row for a day Not worked and one for a Missing day, and none for a day that needs no record", () => {
    expect(
      exportRowsOf(
        worker,
        [
          day("2026-06-03", { notWorked: true }),
          day("2026-06-04"),
          day("2026-06-06"),
        ],
        new Set(["2026-06-04"]),
      ),
    ).toEqual([
      expect.objectContaining({
        date: "2026-06-03",
        start: null,
        end: null,
        endsNextDay: null,
        minutesWorked: 0,
        status: "Not worked",
      }),
      expect.objectContaining({
        date: "2026-06-04",
        start: null,
        end: null,
        endsNextDay: null,
        minutesWorked: null,
        status: "Missing",
      }),
    ]);
  });

  it("gives a day's minutes worked and Expected on the last row of its group alone", () => {
    const rows = exportRowsOf(
      worker,
      [
        day("2026-06-01", {
          stretches: [
            { start: "09:00", end: "13:00" },
            { start: "13:45", end: "17:30" },
          ],
        }),
        day("2026-06-02", {
          stretches: [{ start: "13:00", end: "17:15" }],
          expected: 240,
        }),
        day("2026-06-03", { notWorked: true }),
        day("2026-06-04"),
        day("2026-06-06", {
          stretches: [{ start: "10:00", end: "12:00" }],
          expected: null,
        }),
      ],
      new Set(["2026-06-04"]),
    );

    expect(
      rows.map(({ date, dayMinutesWorked, expectedMinutes }) => [
        date,
        dayMinutesWorked,
        expectedMinutes,
      ]),
    ).toEqual([
      ["2026-06-01", null, null],
      ["2026-06-01", 465, 480],
      ["2026-06-02", 255, 240],
      ["2026-06-03", 0, 480],
      ["2026-06-04", null, 480],
      ["2026-06-06", 120, null],
    ]);
  });

  it("leaves out days outside the Worker's employment", () => {
    expect(
      exportRowsOf(
        worker,
        [
          day("2026-06-01", { employed: false, notWorked: true }),
          day("2026-06-02", { employed: false }),
        ],
        new Set(["2026-06-02"]),
      ),
    ).toEqual([]);
  });

  it("says the Time off on the day, its Half day, and whether the day is Changed", () => {
    expect(
      exportRowsOf(
        worker,
        [
          day("2026-06-01", {
            stretches: [{ start: "13:00", end: "17:00" }],
            changed: true,
            timeOff: [
              { typeName: "Annual leave", half: "morning", state: "approved" },
            ],
          }),
          day("2026-06-02", {
            notWorked: true,
            timeOff: [
              { typeName: "Annual leave", half: null, state: "requested" },
              { typeName: "Sickness", half: "afternoon", state: "recorded" },
            ],
          }),
        ],
        new Set(),
      ),
    ).toEqual([
      expect.objectContaining({
        timeOff: "Annual leave, morning off",
        changed: true,
      }),
      expect.objectContaining({
        timeOff: "Annual leave (requested); Sickness, afternoon off",
        changed: false,
      }),
    ]);
  });

  it("leaves the Account blank for an Unallocated Worker", () => {
    expect(
      exportRowsOf(
        { ...worker, account: null },
        [day("2026-06-01")],
        new Set(["2026-06-01"]),
      ),
    ).toEqual([expect.objectContaining({ account: "" })]);
  });
});

describe("csvOf", () => {
  it("has a header and a line per row, times HH:MM with no zone", () => {
    const rows = exportRowsOf(
      worker,
      [
        day("2026-06-01", {
          stretches: [{ start: "22:00", end: "06:00" }],
          changed: true,
        }),
        day("2026-06-02", { notWorked: true }),
        day("2026-06-03"),
      ],
      new Set(["2026-06-03"]),
    );
    expect(csvOf(rows).split("\r\n")).toEqual([
      "Worker,Worker reference,Account,Date,Start,End,Ends next day,Minutes worked,Day minutes worked,Expected minutes,Day status,Time off,Changed",
      `Íñigo Fernández,${worker.id},Acme Construction,2026-06-01,22:00,06:00,Yes,480,480,480,Recorded,,Yes`,
      `Íñigo Fernández,${worker.id},Acme Construction,2026-06-02,,,,0,0,480,Not worked,,No`,
      `Íñigo Fernández,${worker.id},Acme Construction,2026-06-03,,,,,,480,Missing,,No`,
      "",
    ]);
  });

  it("quotes a field with a comma or a quote, and defuses one a spreadsheet would run", () => {
    const rows = exportRowsOf(
      { ...worker, name: 'Ann "Nan" Lee', account: "=HYPERLINK(1)" },
      [
        day("2026-06-01", {
          notWorked: true,
          timeOff: [
            { typeName: "Annual leave", half: "morning", state: "approved" },
          ],
          expected: 240,
        }),
      ],
      new Set(),
    );
    expect(csvOf(rows).split("\r\n")[1]).toBe(
      `"Ann ""Nan"" Lee",${worker.id},'=HYPERLINK(1),2026-06-01,,,,0,0,240,Not worked,"Annual leave, morning off",No`,
    );
  });

  it("is only the header with no rows", () => {
    expect(csvOf([])).toBe(
      "Worker,Worker reference,Account,Date,Start,End,Ends next day,Minutes worked,Day minutes worked,Expected minutes,Day status,Time off,Changed\r\n",
    );
  });
});

describe("the export's dates", () => {
  it("default to the previous calendar month", () => {
    expect(previousMonthOf("2026-06-15")).toEqual({
      from: "2026-05-01",
      to: "2026-05-31",
    });
    expect(previousMonthOf("2026-01-01")).toEqual({
      from: "2025-12-01",
      to: "2025-12-31",
    });
  });

  it("are read from the query, To capped at today", () => {
    const range = (query: string) =>
      exportRangeOf(new URLSearchParams(query), "2026-06-15");
    expect(range("from=2026-05-01&to=2026-05-31")).toEqual({
      from: "2026-05-01",
      to: "2026-05-31",
    });
    expect(range("from=2026-06-01&to=2026-07-31")).toEqual({
      from: "2026-06-01",
      to: "2026-06-15",
    });
  });

  it("are refused when missing, not dates, or From after To", () => {
    const range = (query: string) =>
      exportRangeOf(new URLSearchParams(query), "2026-06-15");
    expect(range("")).toBeUndefined();
    expect(range("from=2026-05-01")).toBeUndefined();
    expect(range("from=2026-05-01&to=31/05/2026")).toBeUndefined();
    expect(range("from=2026-05-31&to=2026-05-01")).toBeUndefined();
    expect(range("from=2026-06-16&to=2026-06-20")).toBeUndefined();
  });
});
