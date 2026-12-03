import { describe, expect, it } from "vitest";

import { accounts, findAccount, searchAccounts } from "./accounts";

describe("accounts", () => {
  it("have unique ULIDs", () => {
    const ids = accounts.map((account) => account.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id).toMatch(/^[0-9A-HJKMNP-TV-Z]{26}$/);
  });

  it("finds an account by id", () => {
    expect(findAccount(accounts[0].id)).toBe(accounts[0]);
    expect(findAccount("nope")).toBeUndefined();
    expect(findAccount(undefined)).toBeUndefined();
  });

  it("searches names and owners, ignoring case", () => {
    expect(searchAccounts("ACME").map((account) => account.name)).toEqual([
      "Acme Construction",
    ]);
    expect(searchAccounts("tanaka").map((account) => account.name)).toEqual([
      "Evergreen Maintenance",
    ]);
    expect(searchAccounts("  ")).toEqual(accounts);
    expect(searchAccounts("zzz")).toEqual([]);
  });
});
