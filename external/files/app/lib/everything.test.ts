// @vitest-environment node
import { describe, expect, it } from "vitest";

import {
  carriedSearch,
  everythingHref,
  filtersOf,
  isRecordPage,
  keptByEverything,
  noFilters,
} from "./everything.ts";

const id = "01KT5CF9004YBANAWJE00T6GBK";
const filters = {
  types: ["sent", "asked"],
  who: [`worker:${id}`],
  legalEntities: ["none", id],
  statuses: ["overdue"],
} as const;
const of = (href: string) => new URL(href, "http://files").searchParams;

describe("the table's address", () => {
  it("holds its filters and page, and gives them back", () => {
    const href = everythingHref(structuredClone(filters) as never, 3);

    expect(filtersOf(of(href))).toEqual(filters);
    expect(of(href).get("page")).toBe("3");
    expect(everythingHref(noFilters)).toBe("/everything");
  });

  it("drops whatever isn't a filter", () => {
    expect(
      filtersOf(
        new URLSearchParams({
          type: "sent,secret,toString",
          who: `nobody:${id},worker:1,worker:${id}:2`,
          "legal-entity": "Acme",
          status: "constructor",
        }),
      ),
    ).toEqual({ ...noFilters, types: ["sent"] });
  });

  it("lasts from one record to the next, and back", () => {
    const { pathname, search } = new URL(
      everythingHref(structuredClone(filters) as never, 2),
      "http://files",
    );
    const carried = carriedSearch({ pathname, search });
    const next = carriedSearch({ pathname: "/requests/1", search: carried });

    expect(next).toBe(carried);
    expect(`/everything${keptByEverything(next)}`).toBe(pathname + search);
    // Opened from elsewhere, with nothing to go back to.
    expect(carriedSearch({ pathname: "/transfers/1", search: "" })).toBe("");
  });
});

it.each([
  ["/transfers/1", true],
  ["/requests/1", true],
  ["/counterparties/worker/1", true],
  ["/transfers/new", false],
  ["/requests/new", false],
  ["/everything", false],
])("%s is a record's page: %s", (path, is) => {
  expect(isRecordPage(path)).toBe(is);
});
