import { describe, expect, it } from "vitest";

import { filtersOf, isFiltered, searchWith } from "./pay-run-filters";

describe("a Pay runs list kept to a Pay group", () => {
  it("reads `?pay-group=` as its Pay group filter", () => {
    expect(filtersOf("?pay-group=pg-1&view=all&status=blocked")).toEqual({
      payGroupId: "pg-1",
      status: "blocked",
    });
  });

  it("isn't filtered by the Pay group alone", () => {
    expect(isFiltered({ payGroupId: "pg-1" })).toBe(false);
    expect(isFiltered({ payGroupId: "pg-1", overdue: true })).toBe(true);
  });

  it("keeps the Pay group and the view when the other filters clear", () => {
    expect(
      searchWith("?pay-group=pg-1&view=all&q=staff", { payGroupId: "pg-1" }),
    ).toBe("?view=all&pay-group=pg-1");
  });
});

describe("changing a Pay runs list's filters", () => {
  it("goes back to the list's first page, keeping the view", () => {
    expect(
      searchWith("?view=historical&page=3&q=staff", { search: "crew" }),
    ).toBe("?view=historical&q=crew");
  });
});
