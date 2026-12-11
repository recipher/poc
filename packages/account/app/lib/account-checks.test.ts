import { describe, expect, it } from "vitest";

import {
  accountInput,
  fieldErrors,
  noteInput,
} from "../data/account-input.server";
import {
  accountFields,
  checkAccount,
  checkNote,
  noteFields,
} from "./account-checks";

const valid = {
  name: "Ada Builders",
  ownerEmail: "ada@x.test",
  plan: "Team",
  status: "Active",
  country: "GB",
  region: "",
  customerSince: "2026-02-02",
  seats: "10",
};

/** What the server's schema says is wrong with `values`. */
function serverSays(values: Record<string, string>) {
  const parsed = accountInput.safeParse(values);
  return parsed.success ? {} : fieldErrors(parsed.error, accountFields);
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
  ["only spaces", { name: "  ", ownerEmail: " " }],
  ...each("plan", ["Pro", "team"]),
  ...each("status", ["Lapsed", "active"]),
  ...each("country", ["XX", "gb"]),
  ...each("region", ["GB-SCT", " GB-WLS ", "US-TX", "gb-sct", "Scotland"]),
  ["a Region with no country", { country: "", region: "GB-SCT" }],
  ["a Region and seats wrong", { region: "US-TX", seats: "-1" }],
  ...each("ownerEmail", [
    "Ada Byrne",
    "ada@",
    "@x.test",
    "ada@x",
    " ada@x.test ",
    "ada byrne@x.test",
    "ada@@x.test",
  ]),
  ...each("customerSince", [
    "2026-02-30",
    "2024-02-29",
    "2025-02-29",
    "2026-13-01",
    "2026-1-1",
    "20260202",
  ]),
  ...each("seats", [
    "0",
    " 7 ",
    "-1",
    "2.5",
    "1e3",
    "abc",
    "2147483647",
    "2147483648",
  ]),
];

describe("the browser's checks on an Account", () => {
  it.each(cases)("agree with the server's for %s", (_, change) => {
    const values = { ...valid, ...change };

    expect(checkAccount(values)).toEqual(serverSays(values));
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
