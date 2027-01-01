import { accounts } from "@poc/account/seed";
import { memoryPublisher } from "@poc/events/server";
import { withFga } from "@poc/fga/react-router.testing";
import { fakeWriter, type Grants } from "@poc/fga/testing";
import { testDb } from "@poc/db/testing";
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { toggleFilter } from "@poc/ui/testing";
import { createRoutesStub, RouterContextProvider } from "react-router";
import { describe, expect, it, onTestFinished } from "vitest";

import { workers } from "../../db/seed.ts";
import { legalEntities, payGroups } from "../../db/seeded-entities.ts";
import type { DB } from "../../db/types.ts";
import { createWorkerData, workerDataContext } from "../data/workers.server";
import { ownerOf, workforceManagerOf } from "../test/fga";
import { TestRoot } from "../test/test-root";
import { expectNoToast } from "../test/toasts";
import Worker, { loader as workerLoader } from "./worker";
import WorkerChanges, { loader as changesLoader } from "./worker-changes";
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

// Assigning writes, and the tests change Workers, so they get their own
// database.
const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });

const user = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };

const worker = (name: string) => workers.find((w) => w.name === name)!;
const acme = accounts.find((a) => a.name === "Acme Construction")!;

const legalEntityNamed = (legalName: string) =>
  legalEntities.find((each) => each.legalName === legalName)!;
/** The seeded Pay group of the Legal Entity `legalName` called `name`. */
const payGroupOf = (legalName: string, name: string) =>
  payGroups.find(
    (each) =>
      each.legalEntityId === legalEntityNamed(legalName).id &&
      each.name === name,
  )!;
const acmeMonthly = payGroupOf("Acme Construction Ltd", "Monthly");
const recipherMonthly = payGroupOf("Recipher Ltd", "Monthly salaried");
const recipherBv = payGroupOf("Recipher B.V.", "Monthly");

// Sanne works for Acme, in NL; Catalina for Acme, in CL. Move Catalina to
// GB, where Acme has Legal Entities, for the tests to choose among them.
const sanne = worker("Sanne Visser");
const catalina = worker("Catalina Muñoz");
await owner
  .updateTable("workers")
  .set({ country: "GB", region: null })
  .where("id", "=", catalina.id)
  .execute();

/** Puts a Worker in a Pay group directly, as no form could. */
const putIn = (id: string, payGroupId: string | null) =>
  owner
    .updateTable("workers")
    .set({ payGroupId })
    .where("id", "=", id)
    .execute();

/** Archives a Pay group in Worker's Copy until the test finishes. */
async function archivePayGroup(id: string) {
  const archived = (archived: boolean) =>
    owner
      .updateTable("payGroupCopies")
      .set({ archived })
      .where("id", "=", id)
      .execute();
  await archived(true);
  onTestFinished(() => archived(false).then(() => {}));
}

/**
 * Changes a Legal Entity in Worker's Copy, as Entities' Event would, until
 * the test finishes.
 */
async function changeLegalEntity(
  id: string,
  change: { archived?: boolean; country?: string; accountId?: string },
) {
  const was = await owner
    .selectFrom("legalEntityCopies")
    .select(["archived", "country", "accountId"])
    .where("id", "=", id)
    .executeTakeFirstOrThrow();
  const set = (values: typeof change | typeof was) =>
    owner
      .updateTable("legalEntityCopies")
      .set(values)
      .where("id", "=", id)
      .execute();
  await set(change);
  onTestFinished(() => set(was).then(() => {}));
}

/** A request's context, as the root middleware leaves it, for `grants`. */
function requestContext(grants?: Grants) {
  const context = new RouterContextProvider();
  context.set(
    workerDataContext,
    createWorkerData(db, user, memoryPublisher(), fakeWriter()),
  );
  return withFga(context, grants);
}

/** Worker's routes, as a User with `grants`: an Administrator's by default. */
function renderAt(url: string, grants?: Grants) {
  const Stub = createRoutesStub(
    [
      {
        HydrateFallback: () => null,
        id: "root",
        loader: () => ({ shellOrigin: "https://shell.example" }),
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
                  {
                    path: "changes",
                    Component: WorkerChanges,
                    loader: changesLoader,
                  },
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
    requestContext(grants),
  );
  render(<Stub initialEntries={[url]} />);
}

const pane = () => screen.getByRole("region", { name: "Selected Worker" });

/** The Worker's Pay group, as its page's details show it. */
async function shownPayGroup() {
  const region = await screen.findByRole("region", {
    name: "Selected Worker",
  });
  const term = await within(region).findByText("Pay group", {
    selector: "dt",
  });
  return term.nextElementSibling as HTMLElement;
}

describe("a Worker's page", () => {
  it("shows the Pay group and its Legal Entity, each linked to Entities through the Shell", async () => {
    await putIn(sanne.id, recipherBv.id);
    renderAt(`/workers/${sanne.id}`);

    const shown = await shownPayGroup();
    expect(shown).toHaveTextContent("Monthly, Recipher B.V.");
    expect(
      within(shown).getByRole("link", { name: "Monthly" }),
    ).toHaveAttribute(
      "href",
      `https://shell.example/entities/schedules/${recipherBv.id}`,
    );
    expect(
      within(shown).getByRole("link", { name: "Recipher B.V." }),
    ).toHaveAttribute(
      "href",
      `https://shell.example/entities/entities/${recipherBv.legalEntityId}`,
    );
  });

  it("shows the Pay group unlinked to anyone but an Administrator, who can't open Entities", async () => {
    await putIn(sanne.id, recipherBv.id);
    renderAt(`/workers/${sanne.id}`, ownerOf([acme.id]));

    const shown = await shownPayGroup();
    expect(shown).toHaveTextContent("Monthly, Recipher B.V.");
    expect(within(shown).queryByRole("link")).toBeNull();
  });

  it("links the Pay group to Entities for a User who may view its Legal Entity, as its Account's Owner", async () => {
    await putIn(catalina.id, acmeMonthly.id);
    renderAt(`/workers/${catalina.id}`, ownerOf([acme.id]));

    const shown = await shownPayGroup();
    expect(
      within(shown).getByRole("link", { name: "Monthly" }),
    ).toHaveAttribute(
      "href",
      `https://shell.example/entities/schedules/${acmeMonthly.id}`,
    );
    expect(
      within(shown).getByRole("link", { name: "Acme Construction Ltd" }),
    ).toHaveAttribute(
      "href",
      `https://shell.example/entities/entities/${acmeMonthly.legalEntityId}`,
    );
  });

  it("shows a Workforce manager the Pay group as plain text", async () => {
    await putIn(catalina.id, acmeMonthly.id);
    renderAt(`/workers/${catalina.id}`, workforceManagerOf([acme.id]));

    const shown = await shownPayGroup();
    expect(shown).toHaveTextContent("Monthly, Acme Construction Ltd");
    expect(within(shown).queryByRole("link")).toBeNull();
  });

  it("says None yet without a Pay group", async () => {
    await putIn(sanne.id, null);
    renderAt(`/workers/${sanne.id}`);

    expect(await shownPayGroup()).toHaveTextContent(/^None yet$/);
  });

  it("says Unknown Pay group when the Copy doesn't know it yet", async () => {
    await putIn(sanne.id, "01KH00000000000000000000ZZ");
    renderAt(`/workers/${sanne.id}`);

    expect(await shownPayGroup()).toHaveTextContent(/^Unknown Pay group$/);
  });

  it("warns an Administrator that a Worker whose Pay group is Archived is Misassigned", async () => {
    await putIn(sanne.id, recipherBv.id);
    await archivePayGroup(recipherBv.id);
    renderAt(`/workers/${sanne.id}`);

    expect(await shownPayGroup()).toHaveTextContent(
      "Misassigned: Pay group Archived",
    );
  });

  it("warns an Administrator of every reason a Worker is Misassigned", async () => {
    await putIn(sanne.id, recipherBv.id);
    await changeLegalEntity(recipherBv.legalEntityId, {
      archived: true,
      country: "IE",
    });
    renderAt(`/workers/${sanne.id}`);

    expect(await shownPayGroup()).toHaveTextContent(
      "Misassigned: Legal Entity Archived, Legal Entity registered in IE",
    );
  });

  it("warns an Administrator when the Legal Entity belongs to another Account", async () => {
    const brightside = accounts.find((a) => a.name === "Brightside Homes")!;
    await putIn(catalina.id, acmeMonthly.id);
    await changeLegalEntity(acmeMonthly.legalEntityId, {
      accountId: brightside.id,
    });
    renderAt(`/workers/${catalina.id}`);

    expect(await shownPayGroup()).toHaveTextContent(
      "Misassigned: Legal Entity belongs to another Account",
    );
  });

  it("doesn't warn of a Pay group that still fits", async () => {
    await putIn(sanne.id, recipherBv.id);
    renderAt(`/workers/${sanne.id}`);

    expect(await shownPayGroup()).not.toHaveTextContent("Misassigned");
  });

  it("doesn't warn anyone but an Administrator", async () => {
    await putIn(sanne.id, recipherBv.id);
    await archivePayGroup(recipherBv.id);
    renderAt(`/workers/${sanne.id}`, ownerOf([acme.id]));

    expect(await shownPayGroup()).not.toHaveTextContent("Misassigned");
  });
});

describe("an EOR worker's page", () => {
  it("marks them EOR beside their Pay group, of the Internal Legal Entity, to an Administrator", async () => {
    await putIn(sanne.id, recipherBv.id);
    renderAt(`/workers/${sanne.id}`);

    expect(await shownPayGroup()).toHaveTextContent(
      "Monthly, Recipher B.V.EOR",
    );
  });

  it("marks them so to the Account's Owner", async () => {
    await putIn(sanne.id, recipherBv.id);
    renderAt(`/workers/${sanne.id}`, ownerOf([acme.id]));
    expect(within(await shownPayGroup()).getByText("EOR")).toBeVisible();
  });

  it("marks them so to a Workforce manager", async () => {
    await putIn(sanne.id, recipherBv.id);
    renderAt(`/workers/${sanne.id}`, workforceManagerOf([acme.id]));
    expect(within(await shownPayGroup()).getByText("EOR")).toBeVisible();
  });

  it("isn't marked on a Worker in their Account's own Legal Entity's Pay group", async () => {
    await putIn(catalina.id, acmeMonthly.id);
    renderAt(`/workers/${catalina.id}`);

    expect(within(await shownPayGroup()).queryByText("EOR")).toBeNull();
  });

  it("isn't marked on an Unallocated Worker in an Internal Pay group", async () => {
    await putIn(catalina.id, recipherMonthly.id);
    await owner
      .updateTable("workers")
      .set({ accountId: null })
      .where("id", "=", catalina.id)
      .execute();
    onTestFinished(() =>
      owner
        .updateTable("workers")
        .set({ accountId: acme.id })
        .where("id", "=", catalina.id)
        .execute()
        .then(() => {}),
    );
    renderAt(`/workers/${catalina.id}`);

    expect(await shownPayGroup()).toHaveTextContent(/^Monthly salaried/);
    expect(within(await shownPayGroup()).queryByText("EOR")).toBeNull();
  });

  it("isn't marked on a Worker with no Pay group", async () => {
    await putIn(sanne.id, null);
    renderAt(`/workers/${sanne.id}`);

    expect(await shownPayGroup()).toHaveTextContent(/^None yet$/);
  });
});

const list = () => screen.getByRole("region", { name: "Workers" });
/** The list's rows, as text. */
const listed = () =>
  within(list())
    .queryAllByRole("listitem")
    // A filter's chip has no link.
    .filter((item) => within(item).queryByRole("link"))
    .map((item) => item.textContent);
/** What the filters in use say, once the list shows. */
const chips = async () => {
  const region = await screen.findByRole("region", { name: "Workers" });
  return within(within(region).getByRole("list", { name: "Filters in use" }))
    .getAllByRole("listitem")
    .map((item) => item.textContent);
};

describe("the Misassigned filter", () => {
  it("lists an Administrator only the Misassigned Workers", async () => {
    await putIn(sanne.id, recipherBv.id);
    await putIn(catalina.id, acmeMonthly.id);
    await archivePayGroup(recipherBv.id);
    renderAt("/");
    await screen.findByRole("heading", { level: 1, name: "Worker" });

    await toggleFilter("Misassigned");

    await waitFor(() => expect(listed()).toHaveLength(1));
    expect(listed()[0]).toContain("Sanne Visser");
    expect(
      within(list()).getByRole("link", { name: /Sanne Visser/ }),
    ).toHaveAttribute("href", `/workers/${sanne.id}?misassigned`);
    expect(await chips()).toEqual(["Misassigned"]);
    fireEvent.click(
      within(list()).getByRole("button", { name: "Clear filters" }),
    );
    await waitFor(() => expect(listed()).toHaveLength(10));
  });

  it("combines with Show Archived", async () => {
    renderAt("/?misassigned");
    expect(await chips()).toEqual(["Misassigned"]);
    await toggleFilter("Show Archived");

    expect(
      await within(list()).findByText("Filters in use: Misassigned, Archived."),
    ).toBeVisible();
    expect(await chips()).toEqual(["Misassigned", "Archived"]);
    expect(listed()).toEqual([]);
  });

  it("isn't offered to anyone else, nor followed from the URL", async () => {
    await putIn(sanne.id, recipherBv.id);
    await archivePayGroup(recipherBv.id);
    renderAt("/?misassigned", ownerOf([acme.id]));
    await screen.findByRole("heading", { level: 1, name: "Worker" });

    expect(listed().join()).toContain("Catalina Muñoz");
    fireEvent.click(within(list()).getByRole("button", { name: "Filter" }));
    const panel = within(await screen.findByRole("dialog"));
    expect(
      panel.getAllByRole("switch").map((each) => each.closest("label")),
    ).toEqual([
      expect.objectContaining({ textContent: "EOR workers" }),
      expect.objectContaining({ textContent: "Show Archived" }),
    ]);
  });
});

describe("the EOR workers filter", () => {
  const luka = worker("Luka Kovačević");
  const sione = worker("Sione Taufa");

  /**
   * Sanne (Acme) and Luka (Brightside) are EOR workers; Sione, Unallocated,
   * is in an Internal Pay group, and Catalina in Acme's own.
   */
  async function someEorWorkers() {
    await putIn(sanne.id, recipherBv.id);
    await putIn(luka.id, recipherMonthly.id);
    await putIn(sione.id, recipherMonthly.id);
    await putIn(catalina.id, acmeMonthly.id);
    onTestFinished(async () => {
      for (const { id } of [sanne, luka, sione, catalina]) {
        await putIn(id, null);
      }
    });
  }

  it("lists an Administrator exactly the EOR workers", async () => {
    await someEorWorkers();
    renderAt("/");
    await screen.findByRole("heading", { level: 1, name: "Worker" });

    await toggleFilter("EOR workers");

    await waitFor(() => expect(listed()).toHaveLength(2));
    expect(listed().join()).toContain("Luka Kovačević");
    expect(listed().join()).toContain("Sanne Visser");
    expect(
      within(list()).getByRole("link", { name: /Sanne Visser/ }),
    ).toHaveAttribute("href", `/workers/${sanne.id}?eor`);
    expect(await chips()).toEqual(["EOR workers"]);
    fireEvent.click(
      within(list()).getByRole("button", { name: "Clear filters" }),
    );
    await waitFor(() => expect(listed()).toHaveLength(10));
  });

  it("lists an Account's Owner only their Account's EOR workers", async () => {
    await someEorWorkers();
    renderAt("/?eor", ownerOf([acme.id]));
    expect(await chips()).toEqual(["EOR workers"]);

    expect(listed()).toHaveLength(1);
    expect(listed()[0]).toContain("Sanne Visser");
  });

  it("lists a Workforce manager only their Account's EOR workers", async () => {
    await someEorWorkers();
    renderAt("/?eor", workforceManagerOf([acme.id]));
    expect(await chips()).toEqual(["EOR workers"]);

    expect(listed()).toHaveLength(1);
    expect(listed()[0]).toContain("Sanne Visser");
  });

  it("combines with Misassigned, each chip dropping only its own", async () => {
    await someEorWorkers();
    renderAt("/?misassigned&eor");
    expect(await chips()).toEqual(["Misassigned", "EOR workers"]);
    // He's in Croatia, and his Pay group's Legal Entity isn't.
    expect(listed()).toEqual([expect.stringContaining("Luka Kovačević")]);

    fireEvent.click(
      within(list()).getByRole("button", {
        name: "Remove filter: Misassigned",
      }),
    );

    await waitFor(() => expect(listed()).toHaveLength(2));
    expect(await chips()).toEqual(["EOR workers"]);
  });
});

const picker = () =>
  within(pane()).getByRole("combobox", { name: "Pay group" });

/** The choices the Pay group picker offers. */
async function offered() {
  fireEvent.click(picker());
  const listbox = await screen.findByRole("listbox");
  const options = within(listbox)
    .getAllByRole("option")
    .map((option) => option.textContent);
  fireEvent.keyDown(document.activeElement!, { key: "Escape" });
  return options;
}

/**
 * Lets a list just closed hand focus back to its trigger, a tick later,
 * before another opens: landing outside the new one, it would close it.
 */
const settled = () => new Promise((resolve) => setTimeout(resolve));

async function pick(name: string) {
  await settled();
  fireEvent.click(picker());
  fireEvent.click(
    within(await screen.findByRole("listbox")).getByRole("option", { name }),
  );
}

const save = () =>
  fireEvent.click(within(pane()).getByRole("button", { name: "Save" }));

/** Opens Catalina's edit form, as a User with `grants`. */
async function editCatalina(grants?: Grants) {
  renderAt(`/workers/${catalina.id}/edit`, grants);
  await screen.findByRole("heading", { name: "Edit Catalina Muñoz" });
}

describe("the Pay group picker", () => {
  it("offers an Administrator None and the Pay groups that fit the Worker, by Legal Entity then name", async () => {
    await putIn(catalina.id, null);
    await editCatalina();

    expect(picker()).toHaveTextContent("None");
    expect(await offered()).toEqual([
      "None",
      "Fortnightly site staff, Acme Construction Ltd",
      "Monthly, Acme Construction Ltd",
      "Monthly, Acme Construction (Scotland) Ltd",
      "Monthly salaried, Recipher Ltd",
      "Weekly hourly, Recipher Ltd",
    ]);
  });

  it("lets an Administrator assign a Pay group, showing it on the Worker's page", async () => {
    await putIn(catalina.id, null);
    await editCatalina();

    await pick("Monthly, Acme Construction Ltd");
    save();

    await waitFor(async () =>
      expect(await shownPayGroup()).toHaveTextContent(
        "Monthly, Acme Construction Ltd",
      ),
    );
  });

  it("lets an Administrator move a Worker to another Pay group", async () => {
    await putIn(catalina.id, acmeMonthly.id);
    await editCatalina();

    expect(picker()).toHaveTextContent("Monthly, Acme Construction Ltd");
    await pick("Monthly salaried, Recipher Ltd");
    save();

    await waitFor(async () =>
      expect(await shownPayGroup()).toHaveTextContent(
        "Monthly salaried, Recipher Ltd",
      ),
    );
  });

  it("lets an Administrator clear a Worker's Pay group with None", async () => {
    await putIn(catalina.id, acmeMonthly.id);
    await editCatalina();

    await pick("None");
    save();

    await waitFor(async () =>
      expect(await shownPayGroup()).toHaveTextContent(/^None yet$/),
    );
  });

  it("offers the Pay groups of the Country and Account chosen on the form", async () => {
    await putIn(catalina.id, null);
    await editCatalina();

    fireEvent.click(within(pane()).getByRole("combobox", { name: "Country" }));
    fireEvent.click(
      within(await screen.findByRole("listbox")).getByRole("option", {
        name: "Ireland",
      }),
    );
    expect(await offered()).toEqual([
      "None",
      "Weekly, Acme Construction Ireland Ltd",
    ]);

    fireEvent.click(within(pane()).getByRole("combobox", { name: "Account" }));
    fireEvent.click(
      within(await screen.findByRole("listbox")).getByRole("option", {
        name: "No Account",
      }),
    );
    expect(await offered()).toEqual(["None"]);
  });

  it("keeps a Misassigned Worker's Pay group chosen, so an Administrator saves other fields without moving them", async () => {
    await putIn(catalina.id, acmeMonthly.id);
    await archivePayGroup(acmeMonthly.id);
    await editCatalina();

    expect(picker()).toHaveTextContent("Monthly, Acme Construction Ltd");
    expect(await offered()).toContain("Monthly, Acme Construction LtdArchived");
    fireEvent.change(within(pane()).getByLabelText("Role"), {
      target: { value: "Site manager" },
    });
    save();

    await waitFor(async () =>
      expect(await shownPayGroup()).toHaveTextContent(
        "Monthly, Acme Construction Ltd",
      ),
    );
    expect(pane()).toHaveTextContent("Site manager");
  });

  it("keeps a Pay group the Copy doesn't know yet chosen, as Unknown Pay group", async () => {
    const unknown = "01KH00000000000000000000ZZ";
    await putIn(catalina.id, unknown);
    await editCatalina();

    expect(picker()).toHaveTextContent("Unknown Pay group");
    save();

    await waitFor(() =>
      expect(screen.queryByRole("heading", { name: /^Edit/ })).toBeNull(),
    );
    expect(await shownPayGroup()).toHaveTextContent(/^Unknown Pay group$/);
  });

  it("keeps a Worker's Pay group chosen once their Country changes, marked as not fitting", async () => {
    await putIn(catalina.id, acmeMonthly.id);
    await archivePayGroup(acmeMonthly.id);
    await editCatalina();

    fireEvent.click(within(pane()).getByRole("combobox", { name: "Country" }));
    fireEvent.click(
      within(await screen.findByRole("listbox")).getByRole("option", {
        name: "Ireland",
      }),
    );

    expect(picker()).toHaveTextContent(
      "Monthly, Acme Construction Ltd (doesn’t fit)Archived",
    );
    expect(await offered()).toEqual([
      "None",
      "Monthly, Acme Construction Ltd (doesn’t fit)Archived",
      "Weekly, Acme Construction Ireland Ltd",
    ]);
  });

  it("is offered on a new Worker's form to an Administrator, starting at None", async () => {
    renderAt("/workers/new");
    await screen.findByRole("heading", { name: "New Worker" });

    expect(picker()).toHaveTextContent("None");
  });

  it("isn't offered to anyone else, on a new Worker's form", async () => {
    renderAt("/workers/new", ownerOf([acme.id]));
    await screen.findByRole("heading", { name: "New Worker" });

    expect(
      within(pane()).queryByRole("combobox", { name: "Pay group" }),
    ).toBeNull();
    expect(within(pane()).queryByLabelText("Pay group")).toBeNull();
  });

  it("isn't offered to a Workforce manager on the edit form", async () => {
    await putIn(catalina.id, acmeMonthly.id);
    await editCatalina(workforceManagerOf([acme.id]));

    expect(
      within(pane()).queryByRole("combobox", { name: "Pay group" }),
    ).toBeNull();
    expect(within(pane()).getByLabelText("Pay group")).toHaveAttribute(
      "readonly",
    );
  });

  it("shows anyone else the Pay group read-only on the edit form", async () => {
    await putIn(catalina.id, recipherMonthly.id);
    await editCatalina(ownerOf([acme.id]));

    expect(
      within(pane()).queryByRole("combobox", { name: "Pay group" }),
    ).toBeNull();
    expect(within(pane()).getByLabelText("Pay group")).toHaveValue(
      "Monthly salaried, Recipher Ltd",
    );
    expect(within(pane()).getByLabelText("Pay group")).toHaveAttribute(
      "readonly",
    );
  });
});

describe("the new and edit actions", () => {
  const post = (url: string, fields: Record<string, string>) =>
    new Request(url, { method: "POST", body: new URLSearchParams(fields) });
  /** Catalina's fields as her edit form sends them, but for `fields`. */
  const catalinaWith = (fields: Record<string, string>) => ({
    name: catalina.name,
    role: catalina.role,
    location: catalina.location,
    status: catalina.status,
    country: "GB",
    email: catalina.email,
    startDate: catalina.startDate,
    accountId: acme.id,
    ...fields,
  });
  const edit = (fields: Record<string, string>, grants?: Grants) =>
    editAction({
      request: post(
        `http://worker.test/workers/${catalina.id}/edit`,
        catalinaWith(fields),
      ),
      params: { id: catalina.id },
      context: requestContext(grants),
    } as unknown as Parameters<typeof editAction>[0]);
  const payGroupIdOf = async (id: string) =>
    (
      await owner
        .selectFrom("workers")
        .select("payGroupId")
        .where("id", "=", id)
        .executeTakeFirstOrThrow()
    ).payGroupId;

  it("refuse a Pay group that doesn't fit the Worker as a field error", async () => {
    await putIn(catalina.id, null);

    expect(await edit({ payGroupId: recipherBv.id })).toMatchObject({
      init: { status: 400 },
      data: {
        errors: { payGroupId: "That Pay group isn't available for them" },
      },
    });
    expect(await payGroupIdOf(catalina.id)).toBeNull();
  });

  it("keep the Pay group when anyone but an Administrator posts one, as a tampered form would", async () => {
    await putIn(catalina.id, acmeMonthly.id);
    const owners = ownerOf([acme.id]);

    await edit({ payGroupId: recipherMonthly.id, role: "Foreman" }, owners);
    await edit({ payGroupId: "" }, owners);

    expect(await payGroupIdOf(catalina.id)).toBe(acmeMonthly.id);
  });

  it("keep the Pay group when a Workforce manager sets, moves or clears it", async () => {
    await putIn(catalina.id, acmeMonthly.id);
    const managers = workforceManagerOf([acme.id]);

    await edit({ payGroupId: recipherMonthly.id, role: "Foreman" }, managers);
    await edit({ payGroupId: "" }, managers);
    expect(await payGroupIdOf(catalina.id)).toBe(acmeMonthly.id);

    await putIn(catalina.id, null);
    await edit({ payGroupId: acmeMonthly.id }, managers);
    expect(await payGroupIdOf(catalina.id)).toBeNull();
  });

  it("give a Worker anyone but an Administrator adds no Pay group, whatever was posted", async () => {
    const response = await newAction({
      request: post("http://worker.test/workers/new", {
        ...catalinaWith({ payGroupId: recipherMonthly.id }),
        email: "new.starter@example.com",
      }),
      params: {},
      context: requestContext(ownerOf([acme.id])),
    } as unknown as Parameters<typeof newAction>[0]);

    const id = (response as Response).headers
      .get("Location")!
      .split("/")
      .pop()!;
    expect(await payGroupIdOf(id)).toBeNull();
  });

  it("refuse an Account the Pay group no longer fits as an error on the Account", async () => {
    await putIn(catalina.id, acmeMonthly.id);

    expect(
      await edit({ accountId: "", payGroupId: acmeMonthly.id }),
    ).toMatchObject({
      init: { status: 400 },
      data: {
        errors: {
          accountId: `${mismatchIn} Monthly, Acme Construction Ltd belongs to another Account`,
        },
      },
    });
    expect(await payGroupIdOf(catalina.id)).toBe(acmeMonthly.id);
  });

  it("show the refusal on the Pay group field, without a toast", async () => {
    await putIn(catalina.id, null);
    await editCatalina();

    await pick("Monthly, Acme Construction Ltd");
    await owner
      .updateTable("payGroupCopies")
      .set({ archived: true })
      .where("id", "=", acmeMonthly.id)
      .execute();
    save();

    expect(
      await within(pane()).findByText(
        "That Pay group isn't available for them",
      ),
    ).toBeInTheDocument();
    await expectNoToast();
    await owner
      .updateTable("payGroupCopies")
      .set({ archived: false })
      .where("id", "=", acmeMonthly.id)
      .execute();
  });
});

const mismatchIn = "Change or clear their Pay group first:";

describe("a Country or Account edit that would break the Pay group", () => {
  it("is refused beside the Country when an Administrator leaves the Pay group as it is", async () => {
    await putIn(catalina.id, acmeMonthly.id);
    await editCatalina();

    fireEvent.click(within(pane()).getByRole("combobox", { name: "Country" }));
    fireEvent.click(
      within(await screen.findByRole("listbox")).getByRole("option", {
        name: "Ireland",
      }),
    );
    save();

    const country = () =>
      within(pane()).getByRole("combobox", { name: "Country" });
    await waitFor(() =>
      expect(country()).toHaveAccessibleDescription(
        `${mismatchIn} Monthly, Acme Construction Ltd is registered in another Country`,
      ),
    );
    await expectNoToast();
    expect(
      await owner
        .selectFrom("workers")
        .select(["country", "payGroupId"])
        .where("id", "=", catalina.id)
        .executeTakeFirstOrThrow(),
    ).toEqual({ country: "GB", payGroupId: acmeMonthly.id });
  });

  it("is saved when an Administrator picks a Pay group that fits in the same save", async () => {
    await putIn(catalina.id, acmeMonthly.id);
    onTestFinished(() =>
      owner
        .updateTable("workers")
        .set({ country: "GB", region: null })
        .where("id", "=", catalina.id)
        .execute()
        .then(() => {}),
    );
    await editCatalina();

    fireEvent.click(within(pane()).getByRole("combobox", { name: "Country" }));
    fireEvent.click(
      within(await screen.findByRole("listbox")).getByRole("option", {
        name: "Ireland",
      }),
    );
    await pick("Weekly, Acme Construction Ireland Ltd");
    save();

    await waitFor(async () =>
      expect(await shownPayGroup()).toHaveTextContent(
        "Weekly, Acme Construction Ireland Ltd",
      ),
    );
  });

  it("is refused beside the Country, naming the Pay group, for anyone editing", async () => {
    await putIn(catalina.id, acmeMonthly.id);
    await editCatalina(ownerOf([acme.id]));

    fireEvent.click(within(pane()).getByRole("combobox", { name: "Country" }));
    fireEvent.click(
      within(await screen.findByRole("listbox")).getByRole("option", {
        name: "Ireland",
      }),
    );
    save();

    const country = () =>
      within(pane()).getByRole("combobox", { name: "Country" });
    await waitFor(() =>
      expect(country()).toHaveAccessibleDescription(
        `${mismatchIn} Monthly, Acme Construction Ltd is registered in another Country`,
      ),
    );
    await expectNoToast();
    expect(
      (
        await owner
          .selectFrom("workers")
          .select("country")
          .where("id", "=", catalina.id)
          .executeTakeFirstOrThrow()
      ).country,
    ).toBe("GB");
  });
});

/** Each Change shown, top to bottom. */
async function changes() {
  const list = await screen.findByRole("list", { name: "Changes" });
  return within(list)
    .getAllByRole("listitem")
    .filter((item) => item.parentElement === list);
}

/** A Change's fields, as label and value text. */
const fields = (change: HTMLElement) =>
  [...change.querySelectorAll("dt")].map((label) => [
    label.textContent,
    label.nextElementSibling!.textContent,
  ]);

describe("a Worker's Changes tab", () => {
  /**
   * Adds an Acme Worker with `email`, then puts them in Acme's Monthly Pay
   * group and moves them to Recipher Ltd's Monthly salaried, an Internal
   * Legal Entity's, as an Administrator. Returns their id.
   */
  async function movedThroughPayGroups(email: string) {
    const data = createWorkerData(db, user, memoryPublisher(), fakeWriter());
    const input = {
      name: "Rhys Morgan",
      role: "Joiner",
      location: "Cardiff",
      status: "Active" as const,
      country: "GB" as const,
      region: null,
      email,
      startDate: "2026-02-02",
      accountId: acme.id,
    };
    const added = await data.addWorker(input, { administrator: true });
    if (!added.ok) throw new Error(added.failure);
    const { id } = added.value;
    for (const payGroupId of [acmeMonthly.id, recipherMonthly.id]) {
      await data.editWorker(
        id,
        { ...input, payGroupId },
        { administrator: true },
      );
    }
    return id;
  }

  it("links a Pay group to Entities only for a User who may view its Legal Entity, as its Account's Owner", async () => {
    const id = await movedThroughPayGroups("rhys.owner@example.com");
    renderAt(`/workers/${id}/changes`, ownerOf([acme.id], [id]));

    const [moved] = await changes();
    expect(
      within(moved!).getByRole("link", { name: "Acme Construction Ltd" }),
    ).toHaveAttribute(
      "href",
      `https://shell.example/entities/entities/${acmeMonthly.legalEntityId}`,
    );
    expect(
      within(moved!).queryByRole("link", { name: "Recipher Ltd" }),
    ).toBeNull();
  });

  it("shows a Workforce manager every Pay group as plain text", async () => {
    const id = await movedThroughPayGroups("rhys.workforce@example.com");
    renderAt(`/workers/${id}/changes`, {
      ...workforceManagerOf([acme.id]),
      [`worker:${id}`]: ["can_view"],
    });

    const [moved] = await changes();
    expect(fields(moved!)).toEqual([
      [
        "Pay group",
        "Monthly, Acme Construction Ltd → Monthly salaried, Recipher Ltd",
      ],
    ]);
    expect(within(moved!).queryByRole("link")).toBeNull();
  });

  it("shows a change of Pay group by its name and its Legal Entity's, linked to Entities for an Administrator", async () => {
    const id = await movedThroughPayGroups("rhys.morgan@example.com");
    renderAt(`/workers/${id}/changes`);

    const [moved, assigned, first] = await changes();
    expect(fields(moved!)).toEqual([
      [
        "Pay group",
        "Monthly, Acme Construction Ltd → Monthly salaried, Recipher Ltd",
      ],
    ]);
    expect(fields(assigned!)).toEqual([
      ["Pay group", "None → Monthly, Acme Construction Ltd"],
    ]);
    expect(fields(first!)).toContainEqual(["Pay group", "None"]);
    expect(
      within(moved!).getByRole("link", { name: "Recipher Ltd" }),
    ).toHaveAttribute(
      "href",
      `https://shell.example/entities/entities/${recipherMonthly.legalEntityId}`,
    );
  });
});
