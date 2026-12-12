import { newId, SYSTEM } from "@poc/db";
import { testDb } from "@poc/db/testing";
import type { LegalEntityEvent } from "@poc/events";
import { memoryPublisher } from "@poc/events/server";
import { addChange, type ChangeKind } from "@poc/history";
import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import { createEntitiesData } from "../data/legal-entities.server";
import { location, renderAt } from "../test/render";

// The tests add Working weeks and their Changes, so they get their own
// database.
const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });
const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const data = createEntitiesData(db, alice, memoryPublisher<LegalEntityEvent>());

/**
 * Gives `country` a Working week of `days`, with an Added Change by Alice,
 * as Add would, returning its id.
 */
async function add(country: "GB" | "FR", days = [1, 2, 3, 4, 5]) {
  const id = newId();
  await owner
    .insertInto("workingWeeks")
    .values({
      id,
      country,
      days: days as never,
      createdBy: SYSTEM,
      updatedBy: SYSTEM,
    })
    .execute();
  await addChange(owner, {
    record: "working-week",
    kind: "added",
    by: alice,
    before: null,
    after: { id, version: 1, country, days, removed: false },
  });
  return id;
}

/**
 * Records a Change of `kind` by Alice to the Working week `id`, from
 * `before` to `after`, as Set day or Remove would: their writes aren't
 * here yet.
 */
async function change(
  id: string,
  version: number,
  kind: ChangeKind,
  before: Record<string, unknown>,
  after: Record<string, unknown>,
) {
  await addChange(owner, {
    record: "working-week",
    kind,
    by: alice,
    before,
    after: { id, version, ...after },
  });
}

/** Leaves only the seeded Working weeks and their Changes. */
afterEach(async () => {
  const added = await owner
    .deleteFrom("workingWeeks")
    .where("country", "in", ["GB", "FR"])
    .returning("id")
    .execute();
  if (added.length === 0) return;
  await owner
    .deleteFrom("history")
    .where(
      "recordId",
      "in",
      added.map(({ id }) => id),
    )
    .execute();
});

/** The Changes the tab lists, once they show. */
async function changes() {
  return within(
    await screen.findByRole("list", { name: "Changes" }),
  ).getAllByRole("listitem");
}

/** A Change's fields, by label. */
function fieldsOf(change: HTMLElement) {
  const fields = change.querySelector('dl[aria-label="Fields"]')!;
  return Object.fromEntries(
    [...fields.querySelectorAll("dt")].map((label) => [
      label.textContent,
      label.nextElementSibling!.textContent,
    ]),
  );
}

describe("/settings/changes", () => {
  it("shows the Changes tab, current, after Operations teams and Working weeks", async () => {
    renderAt("/settings/changes", data);

    expect(await changes()).not.toHaveLength(0);
    const tabs = within(screen.getByRole("navigation", { name: "Settings" }));
    expect(tabs.getAllByRole("link").map((link) => link.textContent)).toEqual([
      "Operations teams",
      "Working weeks",
      "Changes",
    ]);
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

  it("shows the seeded Countries as Added by System, each with its Working week in short", async () => {
    const shown: Record<string, unknown> = {};
    for (const url of [
      "/settings/changes",
      "/settings/changes?changes-page=2",
    ]) {
      renderAt(url, data);
      for (const added of await changes()) {
        const [, country] = /^Added(.+?)System/.exec(added.textContent) ?? [];
        shown[country!] = fieldsOf(added);
      }
      cleanup();
    }

    expect(Object.keys(shown)).toHaveLength(13);
    expect(shown).toMatchObject({
      "Saudi Arabia": { "Working week": "Sun–Thu" },
      Iran: { "Working week": "Sat–Thu" },
      Nepal: { "Working week": "Sun–Fri" },
      Brunei: { "Working week": "Mon–Thu, Sat" },
    });
  });

  it("shows an Edited Change as its Country's days before and after, in short, by its Author", async () => {
    const id = await add("GB", [1, 2, 3, 4, 7]);
    await change(
      id,
      2,
      "edited",
      { days: [1, 2, 3, 4, 7] },
      { days: [1, 2, 3, 4, 5] },
    );
    renderAt("/settings/changes", data);

    const [edited, added] = await changes();
    expect(edited).toHaveTextContent(/^EditedUnited KingdomAlice/);
    expect(fieldsOf(edited!)).toEqual({ "Working week": "Sun–Thu → Mon–Fri" });
    expect(added).toHaveTextContent(/^AddedUnited KingdomAlice/);
    expect(fieldsOf(added!)).toEqual({ "Working week": "Sun–Thu" });
  });

  it("shows only Working weeks' Changes, not an Operations team's", async () => {
    await add("GB");
    // Added after the Working week, so it would be newest if it were listed.
    await data.addOperationsTeam({
      name: "Settings Changes Team",
      country: "GB",
      region: null,
    });
    renderAt("/settings/changes", data);

    const [newest] = await changes();
    expect(newest).toHaveTextContent(/^AddedUnited KingdomAlice/);
    expect(screen.queryByText(/Settings Changes Team/)).toBeNull();
  });

  it("shows odd weeks in short: a single day, days apart, and all seven", async () => {
    const id = await add("GB", [3]);
    await change(id, 2, "edited", { days: [3] }, { days: [1, 3, 5] });
    await change(
      id,
      3,
      "edited",
      { days: [1, 3, 5] },
      { days: [1, 2, 3, 4, 5, 6, 7] },
    );
    renderAt("/settings/changes", data);

    const [all, apart, single] = await changes();
    expect(fieldsOf(all!)).toEqual({
      "Working week": "Mon, Wed, Fri → Mon–Sun",
    });
    expect(fieldsOf(apart!)).toEqual({ "Working week": "Wed → Mon, Wed, Fri" });
    expect(fieldsOf(single!)).toEqual({ "Working week": "Wed" });
  });

  it("shows a Removed Change, by its Author, as going back to Monday to Friday", async () => {
    const id = await add("GB", [1, 2, 3, 4, 7]);
    await change(
      id,
      2,
      "edited",
      { country: "GB", days: [1, 2, 3, 4, 7], removed: false },
      { country: "GB", days: [1, 2, 3, 4, 5], removed: true },
    );
    await owner
      .updateTable("workingWeeks")
      .set({ removed: true })
      .where("id", "=", id)
      .execute();
    renderAt("/settings/changes", data);

    const [removed] = await changes();
    expect(removed).toHaveTextContent(/^RemovedUnited KingdomAlice/);
    expect(fieldsOf(removed!)).toEqual({ "Working week": "Sun–Thu → Mon–Fri" });
  });

  it("shows a Country added back as Added, at Monday to Friday", async () => {
    const id = await add("GB", [1, 2, 3, 4, 7]);
    await change(
      id,
      2,
      "edited",
      { country: "GB", days: [1, 2, 3, 4, 7], removed: false },
      { country: "GB", days: [1, 2, 3, 4, 5], removed: true },
    );
    await addChange(owner, {
      record: "working-week",
      kind: "added",
      by: alice,
      before: null,
      after: {
        id,
        version: 3,
        country: "GB",
        days: [1, 2, 3, 4, 5],
        removed: false,
      },
    });
    renderAt("/settings/changes", data);

    const [added, removed] = await changes();
    expect(added).toHaveTextContent(/^AddedUnited KingdomAlice/);
    expect(fieldsOf(added!)).toEqual({ "Working week": "Mon–Fri" });
    expect(removed).toHaveTextContent(/^Removed/);
  });

  it("lists the newest first, paged by changes-page", async () => {
    await add("FR");
    renderAt("/settings/changes", data);

    const [newest] = await changes();
    expect(newest).toHaveTextContent(/^AddedFranceAlice/);
    const next = within(
      screen.getByRole("navigation", { name: "Changes pages" }),
    ).getByRole("link", { name: /Next/ });
    expect(next).toHaveAttribute("href", "/settings/changes?changes-page=2");
    fireEvent.click(next);

    await screen.findByRole("link", { name: /Previous/ });
    expect(location()).toBe("/settings/changes?changes-page=2");
    expect(await changes()).toHaveLength(4);
  });
});
