import { describe, expect, it } from "vitest";

import { fieldErrors, workerInput } from "../data/worker-input.server";
import { checkWorker } from "./worker-checks";

const valid = {
  name: "Mia Novak",
  role: "Painter",
  location: "York",
  status: "Active",
  country: "GB",
  email: "mia.novak@example.org",
  startDate: "2026-02-02",
  accountId: "",
};

/** What the server's schema says is wrong with `values`. */
function serverSays(values: Record<string, string>) {
  const parsed = workerInput.safeParse(values);
  return parsed.success ? {} : fieldErrors(parsed.error);
}

const cases: [string, Partial<typeof valid>][] = [
  ["nothing wrong", {}],
  [
    "everything blank",
    Object.fromEntries(Object.keys(valid).map((k) => [k, ""])),
  ],
  ["only spaces", { name: "  ", role: " ", location: "\t" }],
  ["a status not in the list", { status: "Retired" }],
  ["a status in the wrong case", { status: "active" }],
  ["a country not in the list", { country: "XX" }],
  ["a lower-case country", { country: "gb" }],
  ...[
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
  ].map((email): [string, Partial<typeof valid>] => [
    `the email ${JSON.stringify(email)}`,
    { email },
  ]),
  ...[
    "2026-02-30",
    "2024-02-29",
    "2025-02-29",
    "2026-13-01",
    "2026-1-1",
    "02/02/2026",
    "20260202",
  ].map((startDate): [string, Partial<typeof valid>] => [
    `the start date ${JSON.stringify(startDate)}`,
    { startDate },
  ]),
];

describe("the browser's checks on a Worker", () => {
  it.each(cases)("agree with the server's for %s", (_, change) => {
    const values = { ...valid, ...change };

    expect(checkWorker(values)).toEqual(serverSays(values));
  });
});
