import { screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { location, renderAt, shownAt } from "../test/render";

describe("/", () => {
  it("redirects to the Legal Entities, keeping the search", async () => {
    renderAt("/?q=recipher&page=2");

    expect(
      await screen.findByRole("heading", { level: 1, name: "Legal Entities" }),
    ).toBeVisible();
    expect(location()).toBe("/entities?q=recipher&page=2");
  });
});

describe("/entities", () => {
  it("shows the empty Legal Entities column, and asks to select a legal entity beside it", async () => {
    renderAt("/entities");

    const list = await screen.findByRole("region", { name: "Legal Entities" });
    expect(within(list).getByText("No legal entities.")).toBeVisible();
    expect(screen.getByText("Select a legal entity")).toBeVisible();
  });

  it("shows the list alone below md, and beside the selection from md", async () => {
    renderAt("/entities");

    const list = await screen.findByRole("region", { name: "Legal Entities" });
    const selected = screen.getByRole("region", {
      name: "Selected legal entity",
    });
    expect(shownAt(list)).toEqual({ sm: true, md: true, lg: true });
    expect(shownAt(selected)).toEqual({ sm: false, md: true, lg: true });
  });
});

describe("the sections strip", () => {
  it("reads Legal Entities · Milestones · Schedules · Settings", async () => {
    renderAt("/entities");

    const strip = await screen.findByRole("navigation", { name: "Sections" });
    expect(
      within(strip)
        .getAllByRole("listitem")
        .map((item) => item.textContent),
    ).toEqual(["Legal Entities", "Milestones", "Schedules", "Settings"]);
  });

  it("links Legal Entities, the current section, keeping the search", async () => {
    renderAt("/entities?q=recipher");

    const strip = await screen.findByRole("navigation", { name: "Sections" });
    const live = within(strip).getByRole("link", { name: "Legal Entities" });
    expect(live).toHaveAttribute("href", "/entities?q=recipher");
    expect(live).toHaveAttribute("aria-current", "page");
  });

  it("greys the other three, which link nowhere", async () => {
    renderAt("/entities");

    const strip = await screen.findByRole("navigation", { name: "Sections" });
    expect(within(strip).getAllByRole("link")).toHaveLength(1);
    for (const name of ["Milestones", "Schedules", "Settings"]) {
      const section = within(strip).getByText(name);
      expect(section).toHaveAttribute("aria-disabled", "true");
      expect(section).toHaveClass("text-muted-foreground");
    }
  });
});
