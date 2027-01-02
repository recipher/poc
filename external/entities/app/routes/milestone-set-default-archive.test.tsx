import { testDb } from "@poc/db/testing";
import type { LegalEntityEvent } from "@poc/events";
import { memoryPublisher } from "@poc/events/server";
import { networkFailure, serverError } from "@poc/ui/react-router.testing";
import { expectNoToast, findToast, queryToast } from "@poc/ui/testing";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import { createEntitiesData } from "../data/legal-entities.server";
import {
  addMilestoneSet,
  removeAddedMilestoneSets,
} from "../test/milestone-sets";
import { location, renderAt } from "../test/render";
import { fieldsOf, rowsIn } from "../test/list";

const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });
const data = createEntitiesData(
  db,
  { id: "auth0|alice", name: "Alice", email: "alice@example.com" },
  memoryPublisher<LegalEntityEvent>(),
);

afterEach(() => removeAddedMilestoneSets(owner));

async function idOf(name: string) {
  const { id } = await owner
    .selectFrom("milestoneSets")
    .select("id")
    .where("name", "=", name)
    .executeTakeFirstOrThrow();
  return id;
}

const addSpare = (archived = false) =>
  addMilestoneSet(owner, {
    name: "Spare",
    frequency: "monthly",
    kind: "internal",
    versions: 3,
    archived,
  });

const pane = () =>
  screen.getByRole("region", { name: "Selected Milestone set" });

async function header(name: string) {
  const heading = await within(
    await screen.findByRole("region", { name: "Selected Milestone set" }),
  ).findByRole("heading", { level: 2, name });
  return heading.closest("header")!;
}

const listed = async () =>
  (await rowsIn("Milestone sets")).map(
    (row) =>
      fieldsOf(row)[0] +
      (within(row).queryByText("Default") ? " (default)" : ""),
  );

async function archive(name: string) {
  fireEvent.click(
    within(await header(name)).getByRole("button", { name: "Archive" }),
  );
  fireEvent.click(
    within(await screen.findByRole("dialog")).getByRole("button", {
      name: "Archive",
    }),
  );
}

async function newestChange() {
  fireEvent.click(within(pane()).getByRole("link", { name: "Changes" }));
  const [change] = within(
    await screen.findByRole("list", { name: "Changes" }),
  ).getAllByRole("listitem");
  const fields = change!.querySelector('dl[aria-label="Fields"]')!;
  return {
    change: change!,
    fields: Object.fromEntries(
      [...fields.querySelectorAll("dt")].map((label) => [
        label.textContent,
        label.nextElementSibling!.textContent,
      ]),
    ),
  };
}

describe("a Milestone set's header", () => {
  it("has Make default and Archive on an open set that isn't the default", async () => {
    const id = await addSpare();
    renderAt(`/milestones/${id}`, data);
    const actions = await header("Spare");

    expect(
      within(actions).getByRole("button", { name: "Make default" }),
    ).toBeEnabled();
    expect(
      within(actions).getByRole("button", { name: "Archive" }),
    ).toBeEnabled();
    expect(
      within(actions).queryByRole("button", { name: "Restore" }),
    ).not.toBeInTheDocument();
  });

  it("has no Make default on the default, and Archive disabled, saying why", async () => {
    const id = await idOf("Monthly (internal)");
    renderAt(`/milestones/${id}`, data);
    const actions = await header("Monthly (internal)");

    expect(
      within(actions).queryByRole("button", { name: "Make default" }),
    ).not.toBeInTheDocument();
    const archiveButton = within(actions).getByRole("button", {
      name: "Archive",
    });
    expect(archiveButton).toBeDisabled();
    expect(archiveButton).toHaveAccessibleDescription(
      "Make another set the default first",
    );
    expect(
      screen.queryByRole("tooltip", {
        name: "Make another set the default first",
      }),
    ).not.toBeInTheDocument();

    fireEvent.focus(archiveButton.parentElement!);

    expect(
      await screen.findByRole("tooltip", {
        name: "Make another set the default first",
      }),
    ).toBeInTheDocument();
  });

  it("has only Restore on an Archived set, which keeps its versions", async () => {
    const id = await addSpare(true);
    renderAt(`/milestones/${id}?archived`, data);
    const actions = await header("Spare");

    expect(
      within(actions).getByRole("button", { name: "Restore" }),
    ).toBeInTheDocument();
    expect(
      within(actions).queryByRole("button", { name: "Make default" }),
    ).not.toBeInTheDocument();
    expect(
      within(actions).queryByRole("button", { name: "Archive" }),
    ).not.toBeInTheDocument();
    expect(within(pane()).queryByRole("link", { name: /Edit/ })).toBeNull();
    expect(actions).toHaveTextContent("Version 3");
  });

  it("shows no toast when its address is opened", async () => {
    const id = await addSpare();
    renderAt(`/milestones/${id}`, data);
    await header("Spare");

    await expectNoToast();
  });
});

describe("making a Milestone set the default", () => {
  it("makes it the default in place of the old one, keeping the query, with a toast, and its Changes say Default", async () => {
    const id = await addSpare();
    renderAt(`/milestones/${id}?frequency=monthly&kind=internal`, data);
    expect(await listed()).toEqual(["Monthly (internal) (default)", "Spare"]);

    fireEvent.click(
      within(await header("Spare")).getByRole("button", {
        name: "Make default",
      }),
    );

    expect(await findToast("status")).toHaveTextContent(
      "Spare is now the default",
    );
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await waitFor(async () =>
      expect(await listed()).toEqual(["Monthly (internal)", "Spare (default)"]),
    );
    const actions = await header("Spare");
    expect(within(actions).getByText("Default")).toBeInTheDocument();
    expect(
      within(actions).queryByRole("button", { name: "Make default" }),
    ).not.toBeInTheDocument();
    expect(
      within(actions).getByRole("button", { name: "Archive" }),
    ).toBeDisabled();
    expect(location()).toBe(
      `/milestones/${id}?frequency=monthly&kind=internal`,
    );

    const { change, fields } = await newestChange();
    expect(change).toHaveTextContent(/^Edited\s*Alice/);
    expect(fields).toEqual({ Default: "No → Yes" });
  });

  it("makes an Off-cycle milestone set its kind's default within the Off-cycle pool", async () => {
    const id = await addMilestoneSet(owner, {
      name: "Bonus run",
      frequency: null,
      kind: "internal",
    });
    renderAt(`/milestones/${id}?frequency=off-cycle&kind=internal`, data);
    expect(await listed()).toEqual([
      "Bonus run",
      "Off-cycle (internal) (default)",
    ]);

    fireEvent.click(
      within(await header("Bonus run")).getByRole("button", {
        name: "Make default",
      }),
    );

    await waitFor(async () =>
      expect(await listed()).toEqual([
        "Bonus run (default)",
        "Off-cycle (internal)",
      ]),
    );
  });

  it("refuses a set Archived meanwhile, saying why, and shows it as it is", async () => {
    const id = await addSpare();
    renderAt(`/milestones/${id}`, data);
    const actions = await header("Spare");
    await data.archiveMilestoneSet(id);

    fireEvent.click(
      within(actions).getByRole("button", { name: "Make default" }),
    );

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Couldn’t make default Spare: it’s Archived now",
    );
    expect(
      await within(pane()).findByRole("button", { name: "Restore" }),
    ).toBeInTheDocument();
    expect(queryToast("status")).toBeNull();
  });

  it.each([
    ["the network fails", networkFailure],
    ["the server fails", serverError],
  ])(
    "keeps the page as it was when %s, with an error toast",
    async (_, server) => {
      const id = await addSpare();
      renderAt(`/milestones/${id}`, data, { server });

      fireEvent.click(
        within(await header("Spare")).getByRole("button", {
          name: "Make default",
        }),
      );

      expect(await screen.findByRole("alert")).toHaveTextContent(
        "Couldn’t make default Spare: something went wrong. Try again.",
      );
      expect(queryToast("status")).toBeNull();
      expect(
        within(await header("Spare")).getByRole("button", {
          name: "Make default",
        }),
      ).toBeInTheDocument();
    },
  );
});

describe("archiving a Milestone set", () => {
  it("asks first, then shows it Archived and gone from the list, keeping the query, with a toast, and its Changes say Archived", async () => {
    const id = await addSpare();
    renderAt(`/milestones/${id}?q=spare`, data);
    expect(await listed()).toEqual(["Spare"]);

    fireEvent.click(
      within(await header("Spare")).getByRole("button", { name: "Archive" }),
    );
    const dialog = await screen.findByRole("dialog", {
      name: "Archive Spare?",
    });
    expect(dialog).toHaveTextContent(
      "Pay groups that name it keep it, but it can’t be newly chosen. To restore it, turn on Show Archived under Filter.",
    );
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );

    await archive("Spare");

    expect(await findToast("status")).toHaveTextContent("Archived Spare");
    await waitFor(async () =>
      expect(
        within(await header("Spare")).getByText("Archived"),
      ).toBeInTheDocument(),
    );
    const actions = await header("Spare");
    expect(
      within(actions).getByRole("button", { name: "Restore" }),
    ).toBeInTheDocument();
    expect(actions).toHaveTextContent("Version 3");
    await waitFor(() =>
      expect(screen.getByText("No Milestone sets match")).toBeVisible(),
    );
    expect(location()).toBe(`/milestones/${id}?q=spare`);

    const { change, fields } = await newestChange();
    expect(change).toHaveTextContent(/^Archived\s*Alice/);
    expect(fields).toEqual({ Archived: "No → Yes" });
  });

  it("refuses a set made the default meanwhile, saying why, and shows it as it is", async () => {
    const id = await addSpare();
    renderAt(`/milestones/${id}`, data);
    await header("Spare");
    await data.makeMilestoneSetDefault(id);

    await archive("Spare");

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Couldn’t archive Spare: it’s the default now",
    );
    await waitFor(async () =>
      expect(
        within(await header("Spare")).getByRole("button", { name: "Archive" }),
      ).toBeDisabled(),
    );
    expect(queryToast("status")).toBeNull();
  });

  it.each([
    ["the network fails", networkFailure],
    ["the server fails", serverError],
  ])(
    "keeps the dialog open when %s, saying so, to try again",
    async (_, server) => {
      const id = await addSpare();
      renderAt(`/milestones/${id}`, data, { server });

      await archive("Spare");

      const dialog = screen.getByRole("dialog");
      expect(await within(dialog).findByRole("alert")).toHaveTextContent(
        "Couldn’t archive Spare: something went wrong. Try again.",
      );
      expect(queryToast("status")).toBeNull();
      expect(queryToast("alert")).toBeNull();
      fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
      expect(within(await header("Spare")).queryByText("Archived")).toBeNull();
    },
  );
});

describe("restoring a Milestone set", () => {
  it("restores it without asking, back into the list, with a toast, and its Changes say so", async () => {
    const id = await addSpare(true);
    renderAt(`/milestones/${id}?q=spare`, data);

    fireEvent.click(
      within(await header("Spare")).getByRole("button", { name: "Restore" }),
    );

    expect(await findToast("status")).toHaveTextContent("Restored Spare");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await waitFor(async () =>
      expect(within(await header("Spare")).queryByText("Archived")).toBeNull(),
    );
    expect(
      within(await header("Spare")).getByRole("button", {
        name: "Make default",
      }),
    ).toBeInTheDocument();
    await waitFor(async () => expect(await listed()).toEqual(["Spare"]));

    const { change, fields } = await newestChange();
    expect(change).toHaveTextContent(/^Restored\s*Alice/);
    expect(fields).toEqual({ Archived: "Yes → No" });
  });

  it("keeps the page as it was when the server fails, with an error toast", async () => {
    const id = await addSpare(true);
    renderAt(`/milestones/${id}`, data, { server: serverError });

    fireEvent.click(
      within(await header("Spare")).getByRole("button", { name: "Restore" }),
    );

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Couldn’t restore Spare: something went wrong. Try again.",
    );
    expect(queryToast("status")).toBeNull();
    expect(
      within(await header("Spare")).getByText("Archived"),
    ).toBeInTheDocument();
  });
});
