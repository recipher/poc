// @vitest-environment node
import { describe, expect, it } from "vitest";

import type { ListedPolicy } from "../data/policies-data.ts";
import {
  policiesPage,
  policiesSearchFor,
  policiesSearchOf,
} from "./policies-search.ts";

const listed = (
  country: string | null,
  region: string | null = null,
  accountName: string | null = null,
) =>
  ({
    id: [country ?? "default", region, accountName].filter(Boolean).join("/"),
    country,
    region,
    accountId: accountName && accountName.toLowerCase(),
    accountName,
  }) as unknown as ListedPolicy;

const countries = ["AL", "AM", "AT", "AU", "AZ", "BA", "BE", "BG", "BY"];
/** The Default's, nine Countries', then Canada's with five under it. */
const all = [
  listed(null),
  ...countries.map((country) => listed(country)),
  listed("CA"),
  listed("CA", null, "Acme"),
  listed("CA", "CA-ON", "Acme"),
  listed("CA", "CA-ON"),
  listed("CA", "CA-QC"),
];
const ids = ({ policies }: ReturnType<typeof policiesPage>) =>
  policies.map(({ id }) => id);

describe("the list of Policies' address", () => {
  it("holds its search and page, and what else a Policy's page asks for", () => {
    expect(policiesSearchOf("?q=can&page=2&view=changes")).toEqual({
      query: "can",
      page: 2,
    });
    expect(policiesSearchFor({ query: " can ", page: 2 })).toBe(
      "?q=can&page=2",
    );
    expect(policiesSearchFor({ query: "can" }, { view: "changes" })).toBe(
      "?q=can&view=changes",
    );
    expect(policiesSearchFor(policiesSearchOf(""))).toBe("");
  });
});

describe("a page of Policies", () => {
  it("counts every Policy, ten a page, the Default once", () => {
    const first = policiesPage(all, { query: "" }, "/policies");
    expect(first).toMatchObject({ page: 1, pages: 2, size: 10, total: 15 });
    expect(ids(first)).toEqual(["default", ...countries]);
    const last = policiesPage(all, { query: "", page: 9 }, "/policies");
    expect(last.page).toBe(2);
    expect(ids(last)).toHaveLength(5);
  });

  it("opens at the Policy open, unless the address names a page", () => {
    const open = "/policies/CA/regions/CA-ON/acme";
    expect(policiesPage(all, { query: "" }, open).page).toBe(2);
    expect(policiesPage(all, { query: "", page: 1 }, open).page).toBe(1);
    expect(policiesPage(all, { query: "" }, "/policies/PH").page).toBe(1);
  });

  it("keeps what a match is under, by its place's or its Account's name", () => {
    const found = (query: string) =>
      ids(policiesPage(all, { query }, "/policies"));
    expect(found("quebec")).toEqual(["CA", "CA/CA-QC"]);
    expect(found("acme")).toEqual(["CA", "CA/Acme", "CA/CA-ON/Acme"]);
    expect(found("defau")).toEqual(["default"]);
    expect(found("nowhere")).toEqual([]);
  });
});
