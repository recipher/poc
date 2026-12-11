import { testDb } from "@poc/db/testing";
import type { LegalEntityEvent } from "@poc/events";
import { memoryPublisher } from "@poc/events/server";
import { screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import { createEntitiesData } from "../data/legal-entities.server";
import { renderAt } from "../test/render";

// The tests add Working weeks and their Changes, so they get their own
// database.
const db = await testDb<DB>();
const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const data = createEntitiesData(db, alice, memoryPublisher<LegalEntityEvent>());

/** The Changes the tab lists, once they show. */
async function changes() {
  return within(
    await screen.findByRole("list", { name: "Changes" }),
  ).getAllByRole("listitem");
}

describe("/settings/changes", () => {
  it("shows the Changes tab, current, after Working weeks", async () => {
    renderAt("/settings/changes", data);

    expect(await changes()).not.toHaveLength(0);
    const tabs = within(screen.getByRole("navigation", { name: "Settings" }));
    expect(
      tabs.getAllByRole("link").map((link) => link.textContent),
    ).toEqual(["Working weeks", "Changes"]);
    expect(tabs.getByRole("link", { name: "Changes" })).toHaveAttribute(
      "href",
      "/settings/changes",
    );
    expect(tabs.getByRole("link", { name: "Changes" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(
      tabs.getByRole("link", { name: "Working weeks" }),
    ).not.toHaveAttribute("aria-current");
  });
});
