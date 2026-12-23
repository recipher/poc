import { screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { location, renderAt } from "../test/render";

// Track's App header (ADR 0096), its two Sections, and what each shows
// before any Pay run reaches Track.

/** The App header, once its heading shows. */
async function appHeader() {
  return (
    await screen.findByRole("heading", { level: 1, name: "Track" })
  ).closest("header")!;
}

describe("Track", () => {
  it("opens at Pay runs, keeping any search", async () => {
    renderAt("/?status=blocked");

    expect(await screen.findByText("No pay runs to track yet.")).toBeVisible();
    expect(location()).toBe("/pay-runs?status=blocked");
  });

  it.each([
    ["/pay-runs", "Pay runs"],
    ["/pay-groups", "Pay groups"],
  ])(
    "heads %s with Track and its Sections, %s current",
    async (path, current) => {
      renderAt(path);

      const sections = within(await appHeader()).getByRole("navigation", {
        name: "Sections",
      });
      expect(
        within(sections)
          .getAllByRole("link")
          .map((link) => [link.textContent, link.getAttribute("href")]),
      ).toEqual([
        ["Pay runs", "/pay-runs"],
        ["Pay groups", "/pay-groups"],
      ]);
      expect(
        within(sections).getByRole("link", { current: "page" }),
      ).toHaveTextContent(current);
      expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    },
  );

  it("has no App header action", async () => {
    renderAt("/pay-runs");

    expect(within(await appHeader()).queryByRole("button")).toBeNull();
    expect(
      within(await appHeader())
        .getAllByRole("link")
        .map((l) => l.textContent),
    ).toEqual(["Pay runs", "Pay groups"]);
  });

  it.each(["/pay-runs", "/pay-groups"])(
    "says at %s that there are no pay runs to track yet",
    async (path) => {
      renderAt(path);

      expect(
        await screen.findByText("No pay runs to track yet."),
      ).toBeVisible();
    },
  );
});
