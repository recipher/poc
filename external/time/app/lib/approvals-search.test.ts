import { describe, expect, it } from "vitest";

import {
  accountsPage,
  approvalsSearchFor,
  approvalsSearchOf,
} from "./approvals-search";

const accounts = Array.from({ length: 23 }, (_, at) => ({
  id: `a${at + 1}`,
  name: `Account ${at + 1}`,
  archived: at === 22,
}));
const pageAt = (search: string, open?: string) => {
  const { accounts: shown, ...paging } = accountsPage(
    accounts,
    approvalsSearchOf(search),
    open,
  );
  return { ids: shown.map(({ id }) => id), ...paging };
};

describe("the Accounts on a page of Approvals", () => {
  it("are those in use, ten at a time", () => {
    expect(pageAt("")).toMatchObject({
      page: 1,
      pages: 3,
      total: 22,
      size: 10,
    });
    expect(pageAt("?page=3").ids).toEqual(["a21", "a22"]);
    expect(pageAt("?page=9").page).toBe(3);
  });

  it("are only the Archived once asked for", () => {
    expect(pageAt("?archived").ids).toEqual(["a23"]);
  });

  it("match what's searched for, whatever its case", () => {
    expect(pageAt("?q=COUNT+21").ids).toEqual(["a21"]);
  });

  it("include the one that's open, until the address names a page", () => {
    expect(pageAt("", "a15").page).toBe(2);
    expect(pageAt("?page=1", "a15").page).toBe(1);
    expect(pageAt("", "a23").page).toBe(1);
  });

  it("keep their search in the address, the first page named too", () => {
    for (const search of ["", "?q=acme&archived&page=1", "?page=2"]) {
      expect(approvalsSearchFor(approvalsSearchOf(search))).toBe(search);
    }
  });
});
