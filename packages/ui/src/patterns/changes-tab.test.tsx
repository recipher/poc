import { render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  ChangesTab,
  regionValue,
  yesNo,
  type ChangeEntry,
} from "./changes-tab";

const alice = { name: "Alice" };
const at = new Date("2026-01-01T12:00:00Z");

const archived: ChangeEntry = {
  id: "1",
  kind: "archived",
  by: alice,
  at,
  before: { archived: false },
  after: { archived: true },
};
const restored: ChangeEntry = {
  id: "2",
  kind: "restored",
  by: alice,
  at,
  before: { archived: true },
  after: { archived: false },
};

function renderTab(props: { showArchiveFields?: boolean } = {}) {
  render(
    <ChangesTab
      changes={[restored, archived]}
      page={1}
      pages={1}
      size={10}
      total={2}
      href={(to) => `?changes-page=${to}`}
      renderLink={(link) => <a {...link} />}
      fields={{ archived: { label: "Archived", format: yesNo } }}
      {...props}
    />,
  );
  return within(screen.getByRole("list", { name: "Changes" })).getAllByRole(
    "listitem",
  );
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("ChangesTab", () => {
  it("gives the exact time of each Change", () => {
    vi.stubEnv("TZ", "Asia/Tokyo");
    const [restore] = renderTab();

    expect(within(restore!).getByRole("time")).toHaveTextContent(
      /^1 Jan 2026, 21:00$/,
    );
  });

  it("shows Archive and Restore by their kind alone, by default", () => {
    const [restore, archive] = renderTab();

    expect(restore).toHaveTextContent(/^Restored\s*Alice/);
    expect(archive).toHaveTextContent(/^Archived\s*Alice/);
    for (const change of [restore!, archive!]) {
      expect(within(change).queryByRole("definition")).not.toBeInTheDocument();
    }
  });

  it("shows Archive's and Restore's fields when asked to", () => {
    const [restore, archive] = renderTab({ showArchiveFields: true });

    expect(within(restore!).getByRole("definition")).toHaveTextContent(
      "Yes → No",
    );
    expect(within(archive!).getByRole("definition")).toHaveTextContent(
      "No → Yes",
    );
  });

  it("names what a Change is to after its kind, when it says", () => {
    render(
      <ChangesTab
        changes={[{ ...archived, subject: "Pay group Monthly" }, restored]}
        page={1}
        pages={1}
        size={10}
        total={2}
        href={(to) => `?changes-page=${to}`}
        renderLink={(link) => <a {...link} />}
      />,
    );
    const [archive, restore] = within(
      screen.getByRole("list", { name: "Changes" }),
    ).getAllByRole("listitem");

    expect(archive).toHaveTextContent(/^Archived\s*Pay group Monthly\s*Alice/);
    expect(restore).toHaveTextContent(/^Restored\s*Alice/);
  });

  it("shows a Removed Change as Removed, with its fields", () => {
    render(
      <ChangesTab
        changes={[{ ...archived, kind: "removed", subject: "France" }]}
        page={1}
        pages={1}
        size={10}
        total={2}
        href={(to) => `?changes-page=${to}`}
        renderLink={(link) => <a {...link} />}
        fields={{ archived: { label: "Archived", format: yesNo } }}
      />,
    );
    const [removed] = within(
      screen.getByRole("list", { name: "Changes" }),
    ).getAllByRole("listitem");

    expect(removed).toHaveTextContent(/^Removed\s*France\s*Alice/);
    expect(within(removed!).getByRole("definition")).toHaveTextContent(
      "No → Yes",
    );
  });
  it("links a Change to what it points at, when it says", () => {
    render(
      <ChangesTab
        changes={[
          {
            ...restored,
            kind: "edited",
            reason: "Schedule version 2",
            link: { label: "Version 1", href: "/pay-runs/1/versions/1" },
          },
          archived,
        ]}
        page={1}
        pages={1}
        size={10}
        total={2}
        href={(to) => `?changes-page=${to}`}
        renderLink={(link) => <a {...link} />}
      />,
    );
    const [edited, archive] = within(
      screen.getByRole("list", { name: "Changes" }),
    ).getAllByRole("listitem");

    expect(
      within(edited!).getByRole("link", { name: "Version 1" }),
    ).toHaveAttribute("href", "/pay-runs/1/versions/1");
    expect(edited).toHaveTextContent(/Schedule version 2\s*Version 1/);
    expect(within(archive!).queryByRole("link")).toBeNull();
  });
});

describe("regionValue", () => {
  it("names a Region", () => {
    expect(regionValue("DE-BY")).toBe("Bavaria");
  });

  it("shows none, and anything else, raw", () => {
    expect(regionValue(null)).toBe("—");
    expect(regionValue(42)).toBe("42");
  });
});
