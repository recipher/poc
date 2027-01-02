import { describe, expect, it } from "vitest";

import { askedOf, searchForProgress, withAnyFilter } from "./pay-run-views.ts";

const asked = (address: string) => askedOf(new URL(address, "http://track"));

describe("what an address asks the Pay runs page to list", () => {
  it("is the same for a Pay run opened from the List, and its tabs' pages", () => {
    const list = asked("/pay-runs?view=active&page=2");
    expect(asked("/pay-runs/1?view=active&page=2")).toEqual(list);
    expect(
      asked("/pay-runs/1/changes?view=active&page=2&changes-page=3"),
    ).toEqual(list);
  });

  it.each([
    "view=historical",
    "view=active&page=2",
    "view=active&q=acme",
    "view=active&overdue",
    "",
  ])("differs from the Active list's at ?%s", (query) => {
    expect(asked(`/pay-runs?${query}`)).not.toEqual(
      asked("/pay-runs?view=active"),
    );
  });

  it("is the List beside a Pay run opened from Progress", () => {
    expect(asked("/pay-runs").layout).toBe("progress");
    expect(asked("/pay-runs/1").layout).toBe("list");
  });

  it.each(["overdue", "overdue=", "overdue=yes"])(
    "is only the Overdue with ?%s",
    (query) => {
      expect(asked(`/pay-runs?${query}`)).toMatchObject({
        layout: "list",
        filters: { overdue: true },
      });
    },
  );

  it("isn't the Overdue with any other value", () => {
    expect(asked("/pay-runs?overdue=no").filters).toEqual({});
  });

  it.each(["account-party", "account-party=yes"])(
    "is only the Account's to act on with ?%s",
    (query) => {
      expect(asked(`/pay-runs?${query}`)).toMatchObject({
        layout: "progress",
        filters: { accountIsParty: true },
      });
    },
  );
});

it("goes back to Progress at its page, without the List's own filters", () => {
  expect(
    searchForProgress(
      "?q=acme&account-party=yes&progress-page=2&status=blocked",
    ),
  ).toBe("?q=acme&account-party&progress-page=2");
});

describe("what changes with any filter", () => {
  it("names the List's view, for when its last own filter goes", () => {
    expect(withAnyFilter("?overdue=yes")).toMatchObject({ view: "active" });
    expect(withAnyFilter("?view=historical")).toMatchObject({
      view: "historical",
    });
  });

  it("names none on Progress, or beside a Pay run opened from it", () => {
    expect(withAnyFilter("?q=acme")).not.toHaveProperty("view");
  });
});
