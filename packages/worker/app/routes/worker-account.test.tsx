import { memoryPublisher } from "@poc/events/server";
import { withFga } from "@poc/fga/react-router.testing";
import { fakeWriter } from "@poc/fga/testing";
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { accounts } from "@poc/account/seed";
import { testDb } from "@poc/db/testing";
import { focusHandedBack, pickDate } from "@poc/ui/testing";
import { createRoutesStub, RouterContextProvider } from "react-router";
import { describe, expect, it } from "vitest";

import { workers } from "../../db/seed.ts";
import type { DB } from "../../db/types.ts";
import { createWorkerData, workerDataContext } from "../data/workers.server";
import { TestRoot } from "../test/test-root";
import { expectNoToast } from "../test/toasts";
import Worker, { loader as workerLoader } from "./worker";
import WorkerNotes, { loader as notesLoader } from "./worker-notes";
import WorkerEdit, {
  action as editAction,
  loader as editLoader,
} from "./worker-edit";
import WorkerNew, {
  action as newAction,
  loader as newLoader,
} from "./worker-new";
import Workers, { loader as workersLoader } from "./workers";
import WorkersIndex from "./workers-index";

// Assigning writes, and the tests change the Copy, so they get their own
// database.
const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });

const user = {
  id: "auth0|alice",
  name: "Alice",
  email: "alice@example.com",
};

const worker = (name: string) => workers.find((w) => w.name === name)!;
const account = (name: string) => accounts.find((a) => a.name === name)!;
const acme = account("Acme Construction");
const unknownId = "01KH00000000000000000000ZZ";

/** Sets a Worker's Account directly, as no form could. */
const assign = (id: string, accountId: string | null) =>
  owner
    .updateTable("workers")
    .set({ accountId })
    .where("id", "=", id)
    .execute();

/** Archives an Account in Worker's Copy, as Account's Event would. */
const archiveInCopy = (id: string) =>
  owner
    .updateTable("accountCopies")
    .set({ archived: true, version: 2 })
    .where("id", "=", id)
    .execute();

/** A request's context, as the root middleware leaves it. */
function requestContext() {
  const context = new RouterContextProvider();
  context.set(
    workerDataContext,
    createWorkerData(db, user, memoryPublisher(), fakeWriter()),
  );
  return withFga(context);
}

/** Worker's routes under a root whose loader gives `shellOrigin`. */
function renderAt(url: string, { isolated = false } = {}) {
  const shellOrigin = isolated ? undefined : "https://shell.example";
  const Stub = createRoutesStub(
    [
      {
        HydrateFallback: () => null,
        id: "root",
        loader: () => ({ shellOrigin }),
        Component: TestRoot,
        children: [
          {
            Component: Workers,
            loader: workersLoader,
            children: [
              { index: true, Component: WorkersIndex },
              {
                path: "/workers/new",
                Component: WorkerNew,
                loader: newLoader,
                action: newAction,
              },
              {
                path: "/workers/:id",
                Component: Worker,
                loader: workerLoader,
                children: [
                  { index: true, Component: WorkerNotes, loader: notesLoader },
                ],
              },
              {
                path: "/workers/:id/edit",
                Component: WorkerEdit,
                loader: editLoader,
                action: editAction,
              },
            ],
          },
        ],
      },
    ] as Parameters<typeof createRoutesStub>[0],
    requestContext(),
  );
  render(<Stub initialEntries={[url]} />);
}

const pane = () => screen.getByRole("region", { name: "Selected Worker" });

/**
 * The summary line under the Worker's name in its page's header: its role,
 * its status, then its Account.
 */
async function summary(name: string) {
  const heading = await screen.findByRole("heading", { name });
  // The name's line: the name and badges, or with the back arrow, their row.
  const title = heading.parentElement!;
  const line = title.nextElementSibling ? title : title.parentElement!;
  return within(line.nextElementSibling as HTMLElement);
}

const picker = () => within(pane()).getByRole("combobox", { name: "Account" });

/** The names the Account picker offers. */
async function offered() {
  fireEvent.click(picker());
  const listbox = await screen.findByRole("listbox");
  return within(listbox)
    .getAllByRole("option")
    .map((option) => option.textContent);
}

async function pick(name: string) {
  fireEvent.click(picker());
  fireEvent.click(await screen.findByRole("option", { name }));
}

const save = () =>
  fireEvent.click(within(pane()).getByRole("button", { name: "Save" }));

describe("a Worker's page header", () => {
  it("shows its Account after its role, flagged, linked to Account through the Shell", async () => {
    renderAt(`/workers/${worker("Sanne Visser").id}`);

    const line = await summary("Sanne Visser");
    expect(line.getByText("Site supervisor")).toBe(
      line.getByText("Site supervisor").parentElement!.firstElementChild,
    );
    const link = line.getByRole("link", { name: "Acme Construction" });
    expect(link).toHaveAttribute(
      "href",
      `https://shell.example/account/accounts/${acme.id}`,
    );
    expect(link).toHaveAttribute("target", "_top");
    await waitFor(() =>
      expect(link.parentElement!.querySelector("svg")).not.toBeNull(),
    );
    expect(line.queryByText("Archived")).toBeNull();
  });

  it("marks an Account that's been Archived", async () => {
    const brice = worker("Brice Ngono");
    const granite = account("Granite & Co");
    await assign(brice.id, granite.id);
    await archiveInCopy(granite.id);
    renderAt(`/workers/${brice.id}`);

    const line = await summary("Brice Ngono");
    expect(
      line.getByRole("link", { name: "Granite & Co" }),
    ).toBeInTheDocument();
    expect(line.getByText("Archived")).toBeInTheDocument();
  });

  it("says Not allocated without an Account", async () => {
    renderAt(`/workers/${worker("Aminata Diop").id}`);

    const line = await summary("Aminata Diop");
    expect(line.getByText("Not allocated")).toBeInTheDocument();
    expect(line.queryByRole("link")).toBeNull();
  });

  it("says Unknown Account, still linked, when the Copy doesn't know it", async () => {
    const kenji = worker("Kenji Watanabe");
    await assign(kenji.id, unknownId);
    renderAt(`/workers/${kenji.id}`);

    const line = await summary("Kenji Watanabe");
    expect(line.getByRole("link", { name: "Unknown Account" })).toHaveAttribute(
      "href",
      `https://shell.example/account/accounts/${unknownId}`,
    );
  });

  it("disables the Account's link in Isolation", async () => {
    renderAt(`/workers/${worker("Sanne Visser").id}`, { isolated: true });

    const line = await summary("Sanne Visser");
    const link = line.getByRole("link", { name: "Acme Construction" });
    expect(link).toHaveAttribute("aria-disabled", "true");
    expect(link).not.toHaveAttribute("href");
  });
});

describe("the list", () => {
  it("reads Role · Account name", async () => {
    renderAt("/?q=sanne");

    const list = within(await screen.findByRole("list"));
    expect(list.getByText("Sanne Visser").nextElementSibling!.textContent).toBe(
      "Site supervisor · Acme Construction",
    );
  });

  it("reads just the role without an Account", async () => {
    renderAt("/?q=aminata");

    const list = within(await screen.findByRole("list"));
    expect(list.getByText("Aminata Diop").nextElementSibling!.textContent).toBe(
      "Surveyor",
    );
  });

  it("reads Role · Unknown Account when the Copy doesn't know the Account", async () => {
    const kenji = worker("Kenji Watanabe");
    await assign(kenji.id, unknownId);
    renderAt("/?q=kenji");

    const list = within(await screen.findByRole("list"));
    expect(
      list.getByText("Kenji Watanabe").nextElementSibling!.textContent,
    ).toBe(`${kenji.role} · Unknown Account`);
  });

  it("still searches only names and roles", async () => {
    renderAt("/?q=acme");

    expect(await screen.findByText("No Workers match")).toBeInTheDocument();
    expect(screen.getByText("You searched for “acme”.")).toBeInTheDocument();
  });
});

describe("assigning a Worker's Account", () => {
  it("starts a new Worker with No Account, offering the Copy's Accounts by name", async () => {
    await archiveInCopy(account("Granite & Co").id);
    renderAt("/workers/new");
    await screen.findByRole("heading", { name: "New Worker" });

    expect(picker()).toHaveTextContent("No Account");
    expect(await offered()).toEqual([
      "No Account",
      "Acme Construction",
      "Brightside Homes",
      "Cobalt Facilities",
      "Dunmore Estates",
      "Evergreen Maintenance",
      "Fairway Lettings",
      "Harbour Property Group",
    ]);
  });

  it("picks an Account for a new Worker, showing it", async () => {
    renderAt("/workers/new");
    await screen.findByRole("heading", { name: "New Worker" });
    const type = (label: string, value: string) =>
      fireEvent.change(within(pane()).getByLabelText(label), {
        target: { value },
      });
    type("Name", "Mia Novak");
    type("Role", "Painter");
    type("Location", "York");
    fireEvent.keyDown(
      within(pane()).getByRole("combobox", { name: "Status" }),
      { key: "Enter" },
    );
    fireEvent.click(await screen.findByRole("option", { name: "Active" }));
    await focusHandedBack();
    fireEvent.click(within(pane()).getByRole("combobox", { name: "Country" }));
    fireEvent.click(
      await screen.findByRole("option", { name: "United Kingdom" }),
    );
    type("Email", "mia.novak@example.com");
    await pickDate(within(pane()).getByLabelText("Start date"), "2026-02-02");
    await pick("Dunmore Estates");
    save();

    const line = await summary("Mia Novak");
    expect(
      line.getByRole("link", { name: "Dunmore Estates" }),
    ).toBeInTheDocument();
  });

  it("changes a Worker's Account", async () => {
    const luka = worker("Luka Kovačević");
    renderAt(`/workers/${luka.id}/edit`);
    await screen.findByRole("heading", { name: "Edit Luka Kovačević" });

    expect(picker()).toHaveTextContent("Brightside Homes");
    await pick("Evergreen Maintenance");
    save();

    const line = await summary("Luka Kovačević");
    expect(
      line.getByRole("link", { name: "Evergreen Maintenance" }),
    ).toBeInTheDocument();
  });

  it("clears a Worker's Account with No Account", async () => {
    const lotte = worker("Lotte Peeters");
    renderAt(`/workers/${lotte.id}/edit`);
    await screen.findByRole("heading", { name: "Edit Lotte Peeters" });

    await pick("No Account");
    save();

    const line = await summary("Lotte Peeters");
    expect(line.getByText("Not allocated")).toBeInTheDocument();
  });

  it("offers a Worker's current Account though Archived, marked, and keeps it", async () => {
    const tendai = worker("Tendai Moyo");
    const dunmore = account("Dunmore Estates");
    await assign(tendai.id, dunmore.id);
    await archiveInCopy(dunmore.id);
    renderAt(`/workers/${tendai.id}/edit`);
    await screen.findByRole("heading", { name: "Edit Tendai Moyo" });

    expect(picker()).toHaveTextContent("Dunmore EstatesArchived");
    expect(await offered()).toContain("Dunmore EstatesArchived");
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    fireEvent.change(within(pane()).getByLabelText("Role"), {
      target: { value: "Foreman" },
    });
    save();

    const line = await summary("Tendai Moyo");
    expect(within(pane()).getByText("Foreman")).toBeInTheDocument();
    expect(
      line.getByRole("link", { name: "Dunmore Estates" }),
    ).toBeInTheDocument();
  });

  it("shows an Account the Copy doesn't know as Unknown Account, and keeps it", async () => {
    const mariana = worker("Mariana Quispe");
    await assign(mariana.id, unknownId);
    renderAt(`/workers/${mariana.id}/edit`);
    await screen.findByRole("heading", { name: "Edit Mariana Quispe" });

    expect(picker()).toHaveTextContent("Unknown Account");
    save();

    const line = await summary("Mariana Quispe");
    expect(
      line.getByRole("link", { name: "Unknown Account" }),
    ).toBeInTheDocument();
  });
});

describe("the new and edit actions", () => {
  const post = (url: string, fields: Record<string, string>) =>
    new Request(url, { method: "POST", body: new URLSearchParams(fields) });
  const valid = {
    name: "Ana Lima",
    role: "Painter",
    location: "Porto",
    status: "Active",
    country: "PT",
    email: "ana.lima@example.com",
    startDate: "2026-02-02",
  };
  const unavailable = {
    init: { status: 400 },
    data: { errors: { accountId: "That Account is no longer available" } },
  };

  it("refuses an unknown or Archived Account as a field error", async () => {
    const cobalt = account("Cobalt Facilities");
    await archiveInCopy(cobalt.id);

    for (const accountId of [unknownId, cobalt.id]) {
      const fields = { ...valid, accountId };
      expect(
        await newAction({
          request: post("http://worker.test/workers/new", fields),
          params: {},
          context: requestContext(),
        } as unknown as Parameters<typeof newAction>[0]),
      ).toMatchObject({
        ...unavailable,
        data: { ...unavailable.data, values: fields },
      });

      const sione = worker("Sione Taufa");
      expect(
        await editAction({
          request: post(`http://worker.test/workers/${sione.id}/edit`, {
            ...fields,
            email: sione.email,
          }),
          params: { id: sione.id },
          context: requestContext(),
        } as unknown as Parameters<typeof editAction>[0]),
      ).toMatchObject(unavailable);
    }
  });

  it("shows the error on the Account field, without a toast", async () => {
    const harbour = account("Harbour Property Group");
    const juliana = worker("Juliana Ospina");
    renderAt(`/workers/${juliana.id}/edit`);
    await screen.findByRole("heading", { name: "Edit Juliana Ospina" });

    await pick("Harbour Property Group");
    await archiveInCopy(harbour.id);
    save();

    expect(
      await within(pane()).findByText("That Account is no longer available"),
    ).toBeInTheDocument();
    expect(picker()).toHaveAccessibleDescription(
      "That Account is no longer available",
    );
    await expectNoToast();
  });
});
