import { newId } from "@poc/db";
import { testDb } from "@poc/db/testing";
import type { EntitiesEvent } from "@poc/events";
import { memoryPublisher } from "@poc/events/server";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import { createEntitiesData } from "../data/legal-entities.server";
import { renderAt } from "../test/render";
import { networkFailure } from "../test/server-action";

// The tests add Operations teams and members, so they get their own database.
const db = await testDb<DB>();
const data = createEntitiesData(
  db,
  { id: "auth0|alice", name: "Alice", email: "alice@ours.test" },
  memoryPublisher<EntitiesEvent>(),
  { ownDomains: ["ours.test"] },
);

/** Adds an Operations team with `members`, giving its id and Members tab. */
async function teamOf(...members: string[]) {
  const name = `Team ${newId()}`;
  const added = await data.addOperationsTeam({
    name,
    country: "GB",
    region: null,
  });
  if (!added.ok) throw new Error(added.failure);
  const { id } = added.value;
  for (const email of members) await data.addOperationsTeamMember(id, email);
  return { id, name, url: `/settings/operations-teams/${id}/members` };
}

const field = () =>
  screen.findByRole("textbox", { name: "Add a member" }, { timeout: 5000 });

async function add(email: string) {
  fireEvent.change(await field(), { target: { value: email } });
  fireEvent.click(screen.getByRole("button", { name: "Add member" }));
}

const shown = async () =>
  within(await screen.findByRole("list", { name: "Members" }))
    .getAllByRole("listitem")
    .map((item) => item.querySelector("span")!.textContent);

async function remove(email: string) {
  fireEvent.click(
    await screen.findByRole("button", { name: `Remove ${email}` }),
  );
  const dialog = await screen.findByRole("dialog", {
    name: `Remove ${email}?`,
  });
  fireEvent.click(within(dialog).getByRole("button", { name: "Remove" }));
}

describe("an Operations team's Members tab", () => {
  it("adds a member, empties the form and shows them, with a toast", async () => {
    const { url } = await teamOf();
    renderAt(url, data);
    expect(
      await screen.findByText("This operations team has no members yet."),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Members" })).toHaveAttribute(
      "aria-current",
      "page",
    );

    await add(" Pam@Ours.test ");

    expect(await screen.findByText(/^Added\s+Pam@Ours\.test/)).toBeVisible();
    await waitFor(async () => expect(await shown()).toEqual(["pam@ours.test"]));
    expect(await field()).toHaveValue("");
  });

  it.each([
    [
      "pam@elsewhere.test",
      "Enter an email at one of our own domains: ours.test",
    ],
    ["zoe@ours.test", "They’re already a member"],
    ["not-an-email", "Enter a valid email"],
  ])("refuses %s, saying why, and keeps it", async (email, why) => {
    const { id, url } = await teamOf("zoe@ours.test");
    renderAt(url, data);

    await add(email);

    expect(await screen.findByText(why)).toBeInTheDocument();
    expect(await field()).toHaveValue(email);
    expect(await data.listOperationsTeamMembers(id)).toHaveLength(1);
  });

  it("asks before it removes a member", async () => {
    const { url } = await teamOf("pam@ours.test", "zoe@ours.test");
    renderAt(url, data);

    await remove("pam@ours.test");

    expect(await screen.findByText("Removed pam@ours.test")).toBeVisible();
    await waitFor(async () => expect(await shown()).toEqual(["zoe@ours.test"]));
  });

  it("keeps an Archived team's members, to be removed, with no way to add one", async () => {
    const { id, url } = await teamOf("pam@ours.test");
    await data.archiveOperationsTeam(id);
    renderAt(url, data);

    expect(await shown()).toEqual(["pam@ours.test"]);
    expect(
      screen.queryByRole("button", { name: "Add member" }),
    ).not.toBeInTheDocument();

    await remove("pam@ours.test");

    expect(
      await screen.findByText("This operations team has no members yet."),
    ).toBeInTheDocument();
  });

  it("says so, and shows the team as it is now, when it was Archived since the page opened", async () => {
    const { id, url } = await teamOf();
    renderAt(url, data);
    await field();
    await data.archiveOperationsTeam(id);

    await add("pam@ours.test");

    expect(
      await screen.findByText(
        "Couldn’t add pam@ours.test: the operations team is archived now",
      ),
    ).toBeVisible();
    await waitFor(() =>
      expect(
        screen.queryByRole("button", { name: "Add member" }),
      ).not.toBeInTheDocument(),
    );
    expect(await data.listOperationsTeamMembers(id)).toEqual([]);
  });

  it("keeps what was typed when the save fails", async () => {
    const { url } = await teamOf();
    renderAt(url, data, { server: networkFailure });

    await add("pam@ours.test");

    expect(
      await screen.findByText(/^Couldn’t save pam@ours.test/),
    ).toBeVisible();
    expect(await field()).toHaveValue("pam@ours.test");
  });

  it("shows each change to the members on the Changes tab", async () => {
    const { id, url } = await teamOf("pam@ours.test");
    await data.removeOperationsTeamMember(id, "pam@ours.test");
    renderAt(url.replace("/members", "/changes"), data);

    expect((await screen.findAllByText("Members"))[0]).toBeVisible();
    expect(await screen.findAllByText("pam@ours.test")).toHaveLength(2);
    expect(screen.getAllByText(/None/)).toHaveLength(2);
  });
});
