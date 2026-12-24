import { describe, expect, it } from "vitest";

import {
  fieldErrors,
  noteInput,
  workerInput,
} from "../data/worker-input.server";
import {
  checkNote,
  checkWorker,
  noteFields,
  workerFields,
} from "./worker-checks";
import { accountRequired } from "./worker-form.server";

const valid = {
  name: "Mia Novak",
  role: "Painter",
  location: "York",
  status: "Active",
  country: "GB",
  region: "",
  email: "mia.novak@example.org",
  startDate: "2026-02-02",
  serviceDate: "",
  leavingDate: "",
  accountId: "",
};

/** What the server's schema says is wrong with `values`. */
function serverSays(values: Record<string, string>) {
  const parsed = workerInput.safeParse(values);
  return parsed.success ? {} : fieldErrors(parsed.error, workerFields);
}

const each = <K extends keyof typeof valid>(key: K, values: string[]) =>
  values.map((value): [string, Partial<typeof valid>] => [
    `the ${key} ${JSON.stringify(value)}`,
    { [key]: value },
  ]);

const cases: [string, Partial<typeof valid>][] = [
  ["nothing wrong", {}],
  [
    "everything blank",
    Object.fromEntries(Object.keys(valid).map((key) => [key, ""])),
  ],
  ["only spaces", { name: "  ", role: " ", location: "\t" }],
  ...each("status", ["Retired", "active"]),
  ...each("country", ["XX", "gb"]),
  ...each("region", ["GB-SCT", " GB-WLS ", "US-TX", "gb-sct", "Scotland"]),
  ["a Region with no country", { country: "", region: "GB-SCT" }],
  ["a Region and a role wrong", { region: "US-TX", role: "" }],
  ...each("email", [
    "mia@",
    "mia@example",
    "mia@example.c",
    "mia@example.co",
    " mia@example.org ",
    "mia+work@ex-ample.co.uk",
    "m.i.a@example.org",
    ".mia@example.org",
    "mia.@example.org",
    "mi..a@example.org",
    "mia@example..org",
    "mia@-example.org",
    "mia example@example.org",
    "mia@exa_mple.org",
    "o'brien@example.ie",
  ]),
  ...each("startDate", [
    "2026-02-30",
    "2024-02-29",
    "2025-02-29",
    "2026-13-01",
    "2026-1-1",
    "02/02/2026",
    "20260202",
  ]),
  ...each("serviceDate", [
    "2021-03-01",
    " 2021-03-01 ",
    "2021-02-30",
    "01/03/2021",
    "  ",
  ]),
  ...each("leavingDate", [
    "2027-03-31",
    " 2027-03-31 ",
    "2026-02-02",
    "2026-02-30",
    "31/03/2027",
    "  ",
  ]),
];

describe("the browser's checks on a Worker", () => {
  it.each(cases)("agree with the server's for %s", (_, change) => {
    const values = { ...valid, ...change };

    expect(checkWorker(values)).toEqual(serverSays(values));
  });

  it("require an Account when the action does, for anyone but an Administrator", () => {
    const required = { accountRequired: true };

    expect(checkWorker({ ...valid, accountId: " " }, required)).toEqual({
      accountId: accountRequired.accountId,
    });
    expect(checkWorker({ ...valid, accountId: "01KH" }, required)).toEqual({});
  });
});

describe("the browser's checks on a Worker's dates", () => {
  const dated = (startDate: string, leavingDate: string) => ({
    ...valid,
    startDate,
    leavingDate,
  });
  const leavingTooSoon = {
    leavingDate: "Choose a date on or after their start date",
  };
  const startTooLate = {
    startDate: "Choose a date on or before their leaving date",
  };

  it("allow a Leaving date on or after the Start date, past or future", () => {
    expect(checkWorker(dated("2026-02-02", "2026-02-02"))).toEqual({});
    expect(checkWorker(dated("2020-02-02", "2021-06-30"))).toEqual({});
    expect(checkWorker(dated("2026-02-02", "2031-01-01"))).toEqual({});
  });

  it("refuse a new Worker's Leaving date before their Start date, on the Leaving date", () => {
    expect(checkWorker(dated("2026-02-02", "2026-02-01"))).toEqual(
      leavingTooSoon,
    );
  });

  it("refuse moving the Start date past the saved Leaving date, on the Start date", () => {
    const saved = {
      startDate: "2026-02-02",
      serviceDate: null,
      leavingDate: "2026-06-30",
    };

    expect(checkWorker(dated("2026-07-01", "2026-06-30"), { saved })).toEqual(
      startTooLate,
    );
  });

  it("refuse moving the Leaving date before the saved Start date, on the Leaving date", () => {
    const saved = {
      startDate: "2026-02-02",
      serviceDate: null,
      leavingDate: null,
    };

    expect(checkWorker(dated("2026-02-02", "2026-02-01"), { saved })).toEqual(
      leavingTooSoon,
    );
  });

  it("refuse, on the Leaving date, when both change out of order", () => {
    const saved = {
      startDate: "2026-02-02",
      serviceDate: null,
      leavingDate: "2026-06-30",
    };

    expect(checkWorker(dated("2026-08-01", "2026-07-31"), { saved })).toEqual(
      leavingTooSoon,
    );
  });

  it("say nothing of dates the User didn't change, though they're out of order", () => {
    const saved = {
      startDate: "2026-07-01",
      serviceDate: null,
      leavingDate: "2026-06-30",
    };

    expect(checkWorker(dated("2026-07-01", "2026-06-30"), { saved })).toEqual(
      {},
    );
  });

  it("say nothing of the order while either date isn't one", () => {
    expect(checkWorker(dated("2026-02-30", "2026-01-01"))).toEqual({
      startDate: "Choose a date",
    });
  });

  describe("with a Service date", () => {
    const served = (startDate: string, serviceDate: string) => ({
      ...valid,
      startDate,
      serviceDate,
    });
    const serviceTooLate = {
      serviceDate: "Choose a date before their start date",
    };
    const startTooSoon = {
      startDate: "Choose a date after their service date",
    };

    it("allow one before the Start date", () => {
      expect(checkWorker(served("2026-03-01", "2026-02-28"))).toEqual({});
      expect(checkWorker(served("2026-03-01", "2002-03-01"))).toEqual({});
    });

    it("refuse a new Worker's on or after their Start date, on the Service date", () => {
      for (const serviceDate of ["2026-03-01", "2026-03-02"])
        expect(checkWorker(served("2026-03-01", serviceDate))).toEqual(
          serviceTooLate,
        );
    });

    it("refuse moving the Start date to or before the saved one, on the Start date", () => {
      const saved = {
        startDate: "2026-03-01",
        serviceDate: "2021-03-01",
        leavingDate: null,
      };

      for (const startDate of ["2021-03-01", "2021-02-28"])
        expect(checkWorker(served(startDate, "2021-03-01"), { saved })).toEqual(
          startTooSoon,
        );
    });

    it("refuse, on the Service date, when it changes, alone or with the Start date", () => {
      const saved = {
        startDate: "2026-03-01",
        serviceDate: "2021-03-01",
        leavingDate: null,
      };

      for (const startDate of ["2026-03-01", "2026-02-01"])
        expect(checkWorker(served(startDate, "2026-03-01"), { saved })).toEqual(
          serviceTooLate,
        );
    });

    it("say nothing of one the User didn't change, though it's out of order", () => {
      const saved = {
        startDate: "2021-02-01",
        serviceDate: "2021-03-01",
        leavingDate: null,
      };

      expect(
        checkWorker(served("2021-02-01", "2021-03-01"), { saved }),
      ).toEqual({});
    });

    it("refuse it and the Leaving date at once, each on its own field", () => {
      expect(
        checkWorker({
          ...served("2026-03-01", "2026-03-01"),
          leavingDate: "2026-02-01",
        }),
      ).toEqual({ ...serviceTooLate, ...leavingTooSoon });
    });
  });
});

describe("the browser's checks on a Note", () => {
  const noteServerSays = (values: Record<string, string>) => {
    const parsed = noteInput.safeParse(values);
    return parsed.success ? {} : fieldErrors(parsed.error, noteFields);
  };

  it.each([
    ["a Note", "Call back on Tuesday."],
    ["nothing", ""],
    ["only spaces and line breaks", " \n\t "],
    ["2,000 characters", "x".repeat(2_000)],
    ["2,000 characters between spaces", ` ${"x".repeat(2_000)} `],
    ["2,001 characters", "x".repeat(2_001)],
  ])("agree with the server's for %s", (_, text) => {
    expect(checkNote({ text })).toEqual(noteServerSays({ text }));
  });

  it("agree with the server's for no text at all", () => {
    expect(checkNote({})).toEqual(noteServerSays({}));
  });
});
