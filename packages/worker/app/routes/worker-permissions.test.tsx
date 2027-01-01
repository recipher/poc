import { accounts } from "@poc/account/seed";
import { withFga } from "@poc/fga/react-router.testing";
import { memoryPublisher } from "@poc/events/server";
import { administratorGrants, type Grants, fakeWriter } from "@poc/fga/testing";
import { newId } from "@poc/db";
import { testDb } from "@poc/db/testing";
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import {
  createRoutesStub,
  isRouteErrorResponse,
  RouterContextProvider,
  useRouteError,
} from "react-router";
import { describe, expect, it, onTestFinished, vi } from "vitest";

import { workers } from "../../db/seed.ts";
import type { DB } from "../../db/types.ts";
import { createWorkerData, workerDataContext } from "../data/workers.server";
import {
  both,
  hrTeamMemberOf,
  ownerOf,
  workerSelf,
  workforceManagerOf,
} from "../test/fga";
import { TestRoot } from "../test/test-root";
import Worker, {
  action as workerAction,
  ErrorBoundary as WorkerError,
  loader as workerLoader,
} from "./worker";
import WorkerChanges, { loader as changesLoader } from "./worker-changes";
import WorkerEdit, {
  action as editAction,
  ErrorBoundary as EditError,
  loader as editLoader,
} from "./worker-edit";
import WorkerNew, {
  action as newAction,
  loader as newLoader,
} from "./worker-new";
import WorkerNotes, {
  action as notesAction,
  loader as notesLoader,
} from "./worker-notes";
import Workers, { loader as workersLoader } from "./workers";
import WorkersIndex from "./workers-index";

// The tests Archive Workers and edit them, so they get their own database.
const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });

const worker = (name: string) => workers.find((each) => each.name === name)!;
const account = (name: string) => accounts.find((each) => each.name === name)!;
// Tom owns Brightside, Priya Acme and Granite; Robert owns Harbour and works
// for it.
const brightside = account("Brightside Homes");
const acme = account("Acme Construction");
const harbour = account("Harbour Property Group");
const luka = worker("Luka Kovačević"); // Brightside's
const rosa = worker("Rosa Tzul"); // Brightside's
const sanne = worker("Sanne Visser"); // Acme's
const robert = worker("Robert Fugui"); // Harbour's

const alice = {
  id: "auth0|alice",
  name: "Alice",
  email: "alice@example.com",
};

/** Alice's writes, as an Administrator's, made before a test renders. */
const asAlice = createWorkerData(db, alice, memoryPublisher(), fakeWriter());

type Asking = { grants: Grants; stale?: Grants };

/**
 * A request's context for a User asking FGA with `grants`, as the root's
 * middleware leaves it. FGA alone decides what they may do, so they all
 * write as Alice.
 */
function requestContext({ grants, stale }: Asking) {
  const context = new RouterContextProvider();
  context.set(workerDataContext, asAlice);
  return withFga(context, grants, { stale });
}

const asAdministrator: Asking = { grants: administratorGrants() };
// Tom, who owns Brightside.
const asOwner: Asking = { grants: ownerOf([brightside.id]) };
// Sanne, a Worker of Acme's.
const asWorker: Asking = { grants: workerSelf(sanne.id) };
// Robert, who owns Harbour and works for it.
const asBoth: Asking = {
  grants: both(ownerOf([harbour.id]), workerSelf(robert.id)),
};

/** The error page, saying the status it was given. */
function ErrorPage() {
  const error = useRouteError();
  return (
    <h1>{isRouteErrorResponse(error) ? `Error ${error.status}` : "Error"}</h1>
  );
}

/** Renders the App at `url` for a User asking FGA as `asking`. */
function renderAt(url: string, asking: Asking) {
  const Stub = createRoutesStub(
    [
      {
        HydrateFallback: () => null,
        Component: TestRoot,
        ErrorBoundary: ErrorPage,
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
                action: workerAction,
                ErrorBoundary: WorkerError,
                children: [
                  {
                    index: true,
                    Component: WorkerNotes,
                    loader: notesLoader,
                    action: notesAction,
                  },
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
                ErrorBoundary: EditError,
              },
            ],
          },
        ],
      },
    ] as Parameters<typeof createRoutesStub>[0],
    requestContext(asking),
  );
  return render(<Stub initialEntries={[url]} />);
}

/**
 * The Worker's pane beside the list, or, for a User who sees only this
 * Worker, the whole page: its profile split has no list.
 */
const pane = () =>
  screen.queryByRole("region", { name: "Selected Worker" }) ??
  screen.getByRole("main");
/** The Worker's actions in its header, in order. */
const actionsIn = () =>
  [...pane().querySelectorAll("a, button")]
    .map((element) => element.textContent?.trim())
    .filter((name) => ["Edit", "Archive", "Restore"].includes(name ?? ""));

const notFound = async () =>
  expect(
    await screen.findByRole("heading", { name: "Worker not found" }),
  ).toBeInTheDocument();

describe("an Administrator", () => {
  it("may Edit and Archive a Worker", async () => {
    renderAt(`/workers/${luka.id}`, asAdministrator);
    await screen.findByRole("heading", { name: luka.name });

    expect(actionsIn()).toEqual(["Edit", "Archive"]);
  });
});

describe("an Account Owner", () => {
  it("may Edit and Archive their Account's Worker", async () => {
    renderAt(`/workers/${luka.id}`, asOwner);
    await screen.findByRole("heading", { name: luka.name });

    expect(actionsIn()).toEqual(["Edit", "Archive"]);
  });

  it("gets Not found for another Account's Worker", async () => {
    renderAt(`/workers/${sanne.id}`, asOwner);
    await notFound();
  });
});

describe("a Worker", () => {
  it("may only Edit themselves", async () => {
    renderAt(`/workers/${sanne.id}`, asWorker);
    await screen.findByRole("heading", { name: sanne.name });

    expect(actionsIn()).toEqual(["Edit"]);
  });

  it("sees their Account's name, with no link", async () => {
    renderAt(`/workers/${sanne.id}`, asWorker);
    await screen.findByRole("heading", { name: sanne.name });

    expect(within(pane()).getByText(acme.name)).toBeInTheDocument();
    expect(
      within(pane()).queryByRole("link", { name: acme.name }),
    ).not.toBeInTheDocument();
  });

  it("gets Not found for another Worker", async () => {
    renderAt(`/workers/${rosa.id}`, asWorker);
    await notFound();
  });
});

describe("a User who is both", () => {
  it("may Edit and Archive themselves, as their Account's Owner", async () => {
    renderAt(`/workers/${robert.id}`, asBoth);
    await screen.findByRole("heading", { name: robert.name });

    expect(actionsIn()).toEqual(["Edit", "Archive"]);
    expect(
      within(pane()).getByRole("link", { name: harbour.name }),
    ).toBeInTheDocument();
  });
});

const post = (url: string, fields: Record<string, string>) =>
  new Request(`http://worker.test${url}`, {
    method: "POST",
    body: new URLSearchParams(fields),
  });

/** Runs the Worker page's action, as `asking`, with `intent`. */
const archiveAction = (id: string, intent: string, asking: Asking) =>
  workerAction({
    request: post(`/workers/${id}`, { intent, name: "x" }),
    params: { id },
    context: requestContext(asking),
  } as unknown as Parameters<typeof workerAction>[0]);

/** The Worker `id` as it's stored now. */
const stored = (id: string) =>
  db
    .selectFrom("workers")
    .select(["name", "email", "accountId", "archived"])
    .where("id", "=", id)
    .executeTakeFirstOrThrow();

describe("Archiving", () => {
  it("is refused a Worker, who Archives nothing", async () => {
    await expect(
      archiveAction(sanne.id, "archive", asWorker),
    ).rejects.toMatchObject({ init: { status: 403 } });
    expect((await stored(sanne.id)).archived).toBe(false);
  });

  it("is Not found for another Account's Owner", async () => {
    await expect(
      archiveAction(sanne.id, "archive", asOwner),
    ).rejects.toMatchObject({ init: { status: 404 } });
    expect((await stored(sanne.id)).archived).toBe(false);
  });

  it("lets an Account Owner Restore their Account's Worker", async () => {
    const theirs = worker("Tendai Moyo");
    await asAlice.archiveWorker(theirs.id);
    renderAt(`/workers/${theirs.id}`, {
      grants: ownerOf([theirs.accountId!]),
    });
    await screen.findByRole("heading", { name: theirs.name });

    expect(actionsIn()).toEqual(["Restore"]);
  });

  it("leaves an Archived Worker no actions on themselves", async () => {
    const archived = worker("Moussa Ndiaye");
    await asAlice.archiveWorker(archived.id);
    renderAt(`/workers/${archived.id}`, { grants: workerSelf(archived.id) });
    await screen.findByRole("heading", { name: archived.name });

    expect(within(pane()).getByText("Archived")).toBeInTheDocument();
    expect(actionsIn()).toEqual([]);
  });

  it("is refused a former Owner while FGA's reads lag", async () => {
    // Tom handed Brightside on: FGA's reads still say he owns it.
    const former: Asking = { grants: {}, stale: ownerOf([brightside.id]) };
    await expect(
      archiveAction(rosa.id, "archive", former),
    ).rejects.toMatchObject({ init: { status: 404 } });
    expect((await stored(rosa.id)).archived).toBe(false);
  });
});

describe("a User who may not view the Worker", () => {
  it("is told just what they are for one that doesn't exist, beside the list", async () => {
    const said = [];
    for (const id of [sanne.id, newId()]) {
      const { unmount } = renderAt(`/workers/${id}?q=luka`, asOwner);
      await notFound();
      const pane = screen.getByRole("region", { name: "Selected Worker" });
      said.push(within(pane).getByRole("heading").parentElement!.textContent);
      expect(
        within(pane).getByRole("link", { name: "Back to Workers" }),
      ).toHaveAttribute("href", "/?q=luka");
      expect(
        within(screen.getByRole("region", { name: "Workers" })).getByText(
          luka.name,
        ),
      ).toBeInTheDocument();
      unmount();
    }
    expect(said).toEqual(
      Array(2).fill(
        "Worker not foundThe link may be wrong, or you may not have access. Choose another from the list.",
      ),
    );
  });

  it("isn't told a Worker is missing when it's their Archive that's refused", async () => {
    // React logs an error one boundary passes on to the next.
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    const seen = ownerOf([brightside.id]);
    renderAt(`/workers/${luka.id}`, {
      grants: { ...seen, [`worker:${luka.id}`]: ["can_view"] },
      stale: seen,
    });
    fireEvent.click(await screen.findByRole("button", { name: "Archive" }));
    fireEvent.click(
      within(await screen.findByRole("dialog")).getByRole("button", {
        name: "Archive",
      }),
    );

    expect(
      await screen.findByRole("heading", { name: "Error 403" }),
    ).toBeInTheDocument();
    expect(logged).toHaveBeenCalled();
    logged.mockRestore();
  });

  it("is pointed at no list when they see one Worker, or none", async () => {
    const causes =
      "Worker not foundThe link may be wrong, or you may not have access.";
    for (const [asking, text] of [
      [asWorker, causes],
      // With no Workers yet, it's a full page, so it has a way back.
      [{ grants: ownerOf([]) }, `Back to Workers${causes}`],
    ] as const) {
      const { unmount } = renderAt(`/workers/${luka.id}`, asking);
      await notFound();
      expect(screen.getByRole("main").textContent).toBe(text);
      unmount();
    }
  });

  it("gets Not found for an Archived Worker", async () => {
    const archived = worker("Lotte Peeters");
    await asAlice.archiveWorker(archived.id);
    renderAt(`/workers/${archived.id}`, asWorker);
    await notFound();
  });

  it.each([
    ["its Changes", `/workers/${luka.id}/changes`],
    ["its edit form", `/workers/${luka.id}/edit`],
  ])("gets Not found for %s", async (_, url) => {
    renderAt(url, asWorker);
    await notFound();
  });

  it("gets Not found for each loader asked alone, as `?_routes=` asks", async () => {
    const args = {
      request: new Request(`http://worker.test/workers/${luka.id}`),
      params: { id: luka.id },
      context: requestContext(asWorker),
    };
    const loaders = [workerLoader, changesLoader, editLoader] as unknown as ((
      args: unknown,
    ) => Promise<unknown>)[];
    for (const loader of loaders) {
      await expect(loader(args)).rejects.toMatchObject({
        init: { status: 404 },
      });
    }
  });
});

/** The fields a Worker's form submits, as `worker` has them, and `fields`. */
const formOf = (
  worker: (typeof workers)[number],
  fields: Record<string, string> = {},
) => ({
  name: worker.name,
  email: worker.email,
  country: worker.country,
  location: worker.location,
  role: worker.role,
  status: worker.status,
  accountId: worker.accountId ?? "",
  startDate: worker.startDate,
  ...fields,
});

/** Runs the edit action, as `asking`, saving `fields` over the Worker's. */
const editWith = (
  edited: (typeof workers)[number],
  fields: Record<string, string>,
  asking: Asking,
) =>
  editAction({
    request: post(`/workers/${edited.id}/edit`, formOf(edited, fields)),
    params: { id: edited.id },
    context: requestContext(asking),
  } as unknown as Parameters<typeof editAction>[0]);

/** Runs the new action, as `asking`, adding a Worker with `fields`. */
const addWith = (fields: Record<string, string>, asking: Asking) =>
  newAction({
    request: post("/workers/new", {
      ...formOf(luka, { name: "Mia Novak", email: "mia@add.test" }),
      ...fields,
    }),
    params: {},
    context: requestContext(asking),
  } as unknown as Parameters<typeof newAction>[0]);

const field = (label: string) => within(pane()).getByLabelText(label);

/** The Account choices the form's combobox offers, "none" included. */
async function accountChoices() {
  fireEvent.click(within(pane()).getByRole("combobox", { name: "Account" }));
  const listbox = await screen.findByRole("listbox");
  return within(listbox)
    .getAllByRole("option")
    .map((option) => option.textContent?.trim());
}

const notArchivedAccounts = () =>
  db
    .selectFrom("accountCopies")
    .select("name")
    .where("archived", "=", false)
    .orderBy("name")
    .execute();

describe("the edit form", () => {
  it("offers an Administrator every Account that isn't Archived, or none", async () => {
    renderAt(`/workers/${luka.id}/edit`, asAdministrator);
    await screen.findByRole("heading", { name: `Edit ${luka.name}` });

    expect(field("Email")).not.toHaveAttribute("readonly");
    expect(await accountChoices()).toEqual([
      "No Account",
      ...(await notArchivedAccounts()).map(({ name }) => name),
    ]);
  });

  it("offers an Account Owner only their own Accounts, and requires one", async () => {
    renderAt(`/workers/${luka.id}/edit`, asOwner);
    await screen.findByRole("heading", { name: `Edit ${luka.name}` });

    expect(field("Email")).not.toHaveAttribute("readonly");
    expect(await accountChoices()).toEqual([
      "Choose an Account",
      brightside.name,
    ]);
  });

  it("shows a Worker their email and Account read-only, and saves the rest", async () => {
    renderAt(`/workers/${sanne.id}/edit`, asWorker);
    await screen.findByRole("heading", { name: `Edit ${sanne.name}` });

    expect(field("Email")).toHaveAttribute("readonly");
    expect(field("Account")).toHaveAttribute("readonly");
    expect(field("Account")).toHaveValue(acme.name);
    expect(
      within(pane()).queryByRole("combobox", { name: "Account" }),
    ).not.toBeInTheDocument();

    fireEvent.change(field("Role"), { target: { value: "Site manager" } });
    fireEvent.click(within(pane()).getByRole("button", { name: /^Save/ }));

    // Her profile stays beside the form, so wait for the page, not her name.
    expect(await screen.findByText("Site manager")).toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { name: `Edit ${sanne.name}` }),
    ).not.toBeInTheDocument();
    expect((await stored(sanne.id)).accountId).toBe(acme.id);
  });

  it("saves a Worker with no Account, which they may not change", async () => {
    const added = await asAlice.addWorker({
      name: "Noor Unplaced",
      role: "Painter",
      location: "York",
      status: "Active",
      country: "GB",
      region: null,
      email: "noor@unplaced.test",
      startDate: "2026-02-02",
      accountId: null,
    });
    if (!added.ok) throw new Error(added.failure);
    renderAt(`/workers/${added.value.id}/edit`, {
      grants: workerSelf(added.value.id),
    });
    await screen.findByRole("heading", { name: "Edit Noor Unplaced" });

    fireEvent.change(field("Role"), { target: { value: "Site manager" } });
    fireEvent.click(within(pane()).getByRole("button", { name: /^Save/ }));

    expect(await screen.findByText("Site manager")).toBeInTheDocument();
    expect(screen.queryByText("Choose an Account")).not.toBeInTheDocument();
  });

  it("lets a User who is both change their own email and Account", async () => {
    renderAt(`/workers/${robert.id}/edit`, asBoth);
    await screen.findByRole("heading", { name: `Edit ${robert.name}` });

    expect(field("Email")).not.toHaveAttribute("readonly");
    expect(await accountChoices()).toEqual(["Choose an Account", harbour.name]);
  });
});

describe("saving a Worker", () => {
  it("refuses a Worker's change of their email, or their Account", async () => {
    await expect(
      editWith(sanne, { email: "sanne@elsewhere.test" }, asWorker),
    ).rejects.toMatchObject({ init: { status: 403 } });
    await expect(
      editWith(sanne, { accountId: brightside.id }, asWorker),
    ).rejects.toMatchObject({ init: { status: 403 } });

    expect(await stored(sanne.id)).toMatchObject({
      email: sanne.email,
      accountId: acme.id,
    });
  });

  it("lets an Account Owner change their Worker's email", async () => {
    const theirs = worker("Sefo Tuilagi");
    await expect(
      editWith(
        theirs,
        { email: "sefo@owner.test" },
        { grants: ownerOf([theirs.accountId!]) },
      ),
    ).resolves.toMatchObject({ status: 302 });

    expect((await stored(theirs.id)).email).toBe("sefo@owner.test");
  });

  it("refuses an Account Owner's move to someone else's Account", async () => {
    await expect(
      editWith(luka, { accountId: acme.id }, asOwner),
    ).rejects.toMatchObject({ init: { status: 403 } });

    expect((await stored(luka.id)).accountId).toBe(brightside.id);
  });

  it("lets a User who is both move a Worker between Accounts they own", async () => {
    const theirs = worker("Grace Nakato");
    const asTwoOwner: Asking = {
      grants: ownerOf([theirs.accountId!, harbour.id]),
    };

    await expect(
      editWith(theirs, { accountId: harbour.id }, asTwoOwner),
    ).resolves.toMatchObject({ status: 302 });
    expect((await stored(theirs.id)).accountId).toBe(harbour.id);
  });

  it("refuses to clear the Account unless the User is an Administrator", async () => {
    const response = await editWith(luka, { accountId: "" }, asOwner);
    expect(response).toMatchObject({
      init: { status: 400 },
      data: { errors: { accountId: "Choose an Account" } },
    });
    expect((await stored(luka.id)).accountId).toBe(brightside.id);

    const cleared = worker("Neema Mushi");
    await expect(
      editWith(cleared, { accountId: "" }, asAdministrator),
    ).resolves.toMatchObject({ status: 302 });
    expect((await stored(cleared.id)).accountId).toBeNull();
  });

  it("refuses a former Owner while FGA's reads lag", async () => {
    const former: Asking = { grants: {}, stale: ownerOf([brightside.id]) };
    await expect(
      editWith(rosa, { name: "Hijacked" }, former),
    ).rejects.toMatchObject({ init: { status: 404 } });

    expect((await stored(rosa.id)).name).toBe(rosa.name);
  });
});

describe("a Worker's dates", () => {
  /** The Worker's dates, as stored. */
  const datesOf = (id: string) =>
    db
      .selectFrom("workers")
      .select(["startDate", "serviceDate", "leavingDate"])
      .where("id", "=", id)
      .executeTakeFirstOrThrow();
  const theirs = worker("Esther Maetala"); // Brightside's

  it("are read-only to a Worker on their own form, who still saves the rest", async () => {
    renderAt(`/workers/${sanne.id}/edit`, asWorker);
    await screen.findByRole("heading", { name: `Edit ${sanne.name}` });

    const notYours =
      "Only their Account’s Owner or an Administrator can change it";
    expect(field("Start date")).toHaveAttribute("readonly");
    expect(field("Start date")).toHaveValue("15 Mar 2021");
    expect(field("Start date")).toHaveAccessibleDescription(notYours);
    expect(field("Leaving date")).toHaveAttribute("readonly");
    expect(field("Leaving date")).toHaveValue("None yet");
    expect(field("Leaving date")).toHaveAccessibleDescription(notYours);
    expect(within(pane()).queryByLabelText("Service date")).toBeNull();

    fireEvent.change(field("Location"), { target: { value: "Amersfoort" } });
    fireEvent.click(within(pane()).getByRole("button", { name: /^Save/ }));

    expect(await screen.findByText("Amersfoort")).toBeInTheDocument();
    expect(await datesOf(sanne.id)).toEqual({
      startDate: sanne.startDate,
      serviceDate: null,
      leavingDate: null,
    });
  });

  it("show a Worker their own Service date, read-only, kept as they save the rest", async () => {
    await db
      .updateTable("workers")
      .set({ serviceDate: "2016-03-15" })
      .where("id", "=", sanne.id)
      .execute();
    onTestFinished(async () => {
      await db
        .updateTable("workers")
        .set({ serviceDate: null })
        .where("id", "=", sanne.id)
        .execute();
    });
    renderAt(`/workers/${sanne.id}/edit`, asWorker);
    await screen.findByRole("heading", { name: `Edit ${sanne.name}` });

    expect(field("Service date")).toHaveAttribute("readonly");
    expect(field("Service date")).toHaveValue("15 Mar 2016");
    expect(field("Service date")).toHaveAccessibleDescription(
      "Only their Account’s Owner or an Administrator can change it",
    );
    fireEvent.change(field("Location"), { target: { value: "Zeist" } });
    fireEvent.click(within(pane()).getByRole("button", { name: /^Save/ }));

    expect(await screen.findByText("Zeist")).toBeInTheDocument();
    expect((await datesOf(sanne.id)).serviceDate).toBe("2016-03-15");
    for (const serviceDate of ["2010-03-15", ""])
      await expect(
        editWith(sanne, { serviceDate }, asWorker),
      ).rejects.toMatchObject({ init: { status: 403 } });
  });

  it("refuse a Worker's change of their own Start date, Service date or Leaving date", async () => {
    await expect(
      editWith(sanne, { startDate: "2021-04-01" }, asWorker),
    ).rejects.toMatchObject({ init: { status: 403 } });
    await expect(
      editWith(sanne, { leavingDate: "2027-03-31" }, asWorker),
    ).rejects.toMatchObject({ init: { status: 403 } });
    await expect(
      editWith(sanne, { serviceDate: "2016-03-15" }, asWorker),
    ).rejects.toMatchObject({ init: { status: 403 } });

    expect(await datesOf(sanne.id)).toEqual({
      startDate: sanne.startDate,
      serviceDate: null,
      leavingDate: null,
    });
  });

  it("are the Worker's own to no User who is both, though they may change their email", async () => {
    renderAt(`/workers/${robert.id}/edit`, asBoth);
    await screen.findByRole("heading", { name: `Edit ${robert.name}` });

    expect(field("Email")).not.toHaveAttribute("readonly");
    expect(field("Start date")).toHaveAttribute("readonly");
    expect(field("Leaving date")).toHaveAttribute("readonly");
    await expect(
      editWith(robert, { leavingDate: "2027-03-31" }, asBoth),
    ).rejects.toMatchObject({ init: { status: 403 } });
  });

  it.each([
    ["an Account Owner", asOwner],
    ["an Administrator", asAdministrator],
  ])("are set, changed and cleared by %s", async (_, asking) => {
    for (const [startDate, serviceDate, leavingDate] of [
      ["2024-02-01", "2019-02-01", "2027-03-31"],
      ["2024-01-15", "2024-01-14", "2024-01-15"],
      ["2024-01-15", "", ""],
    ]) {
      await expect(
        editWith(theirs, { startDate, serviceDate, leavingDate }, asking),
      ).resolves.toMatchObject({ status: 302 });
      expect(await datesOf(theirs.id)).toEqual({
        startDate,
        serviceDate: serviceDate || null,
        leavingDate: leavingDate || null,
      });
    }
  });

  it("are read-only to a Workforce manager, who still changes the email", async () => {
    const asManager = { grants: workforceManagerOf([brightside.id]) };
    renderAt(`/workers/${luka.id}/edit`, asManager);
    await screen.findByRole("heading", { name: `Edit ${luka.name}` });

    expect(field("Email")).not.toHaveAttribute("readonly");
    expect(field("Start date")).toHaveAttribute("readonly");
    expect(field("Leaving date")).toHaveAttribute("readonly");
    await expect(
      editWith(theirs, { startDate: "2024-02-01" }, asManager),
    ).rejects.toMatchObject({ init: { status: 403 } });
    await expect(
      editWith(theirs, { leavingDate: "2027-03-31" }, asManager),
    ).rejects.toMatchObject({ init: { status: 403 } });
    await expect(
      editWith(theirs, { serviceDate: "2016-03-15" }, asManager),
    ).rejects.toMatchObject({ init: { status: 403 } });
  });

  it("are editable on an Account Owner's form", async () => {
    renderAt(`/workers/${luka.id}/edit`, asOwner);
    await screen.findByRole("heading", { name: `Edit ${luka.name}` });

    expect(field("Start date")).not.toHaveAttribute("readonly");
    expect(field("Service date")).not.toHaveAttribute("readonly");
    expect(field("Leaving date")).not.toHaveAttribute("readonly");
  });
});

describe("adding a Worker", () => {
  it("is Not found for a Worker, who may not add any", async () => {
    renderAt("/workers/new", asWorker);
    await screen.findByRole("heading", { name: "Error 404" });

    await expect(addWith({}, asWorker)).rejects.toMatchObject({
      init: { status: 404 },
    });
  });

  it("offers an Account Owner only their own Accounts, and requires one", async () => {
    renderAt("/workers/new", asOwner);
    await screen.findByRole("heading", { name: "New Worker" });

    expect(await accountChoices()).toEqual([
      "Choose an Account",
      brightside.name,
    ]);
    await expect(
      addWith({ accountId: "", email: "none@add.test" }, asOwner),
    ).resolves.toMatchObject({ init: { status: 400 } });
  });

  it("adds an Account Owner's Worker to their Account, and no one else's", async () => {
    await expect(
      addWith({ accountId: acme.id, email: "acme@add.test" }, asOwner),
    ).rejects.toMatchObject({ init: { status: 403 } });

    await expect(
      addWith({ accountId: brightside.id, email: "tom@add.test" }, asOwner),
    ).resolves.toMatchObject({ status: 302 });
    const added = await db
      .selectFrom("workers")
      .select(["email", "accountId"])
      .where("email", "in", ["acme@add.test", "tom@add.test"])
      .execute();
    expect(added).toEqual([
      { email: "tom@add.test", accountId: brightside.id },
    ]);
  });

  it("fills in the Account the Account's Workers tab gave, as `?account=`", async () => {
    renderAt(`/workers/new?account=${brightside.id}`, asOwner);
    await screen.findByRole("heading", { name: "New Worker" });

    expect(
      within(pane()).getByRole("combobox", { name: "Account" }),
    ).toHaveTextContent(brightside.name);
    expect(pane().querySelector('input[name="accountId"]')).toHaveValue(
      brightside.id,
    );
  });

  it("ignores an `?account=` that isn't one of the form's Account choices", async () => {
    renderAt(`/workers/new?account=${acme.id}`, asOwner);
    await screen.findByRole("heading", { name: "New Worker" });

    expect(
      within(pane()).getByRole("combobox", { name: "Account" }),
    ).toHaveTextContent("Choose an Account");
    expect(pane().querySelector('input[name="accountId"]')).toHaveValue("");
  });

  it("lands on the added Worker's page, leaving `?account=` behind", async () => {
    const response = (await newAction({
      request: post(`/workers/new?account=${brightside.id}&size=20`, {
        ...formOf(luka, { name: "Ana Petrov", email: "ana@add.test" }),
        accountId: brightside.id,
      }),
      params: {},
      context: requestContext(asOwner),
    } as unknown as Parameters<typeof newAction>[0])) as Response;

    const { id } = await db
      .selectFrom("workers")
      .select("id")
      .where("email", "=", "ana@add.test")
      .executeTakeFirstOrThrow();
    expect(response.headers.get("Location")).toBe(`/workers/${id}?size=20`);
  });

  it("lets an Administrator add a Worker with no Account", async () => {
    await expect(
      addWith({ accountId: "", email: "nobody@add.test" }, asAdministrator),
    ).resolves.toMatchObject({ status: 302 });
  });
});

describe("the Changes tab", () => {
  it("shows a Worker their own Changes, with their Authors", async () => {
    await asAlice.archiveWorker(robert.id);
    await asAlice.restoreWorker(robert.id);
    renderAt(`/workers/${robert.id}/changes`, {
      grants: workerSelf(robert.id),
    });

    const list = await screen.findByRole("list", { name: "Changes" });
    expect(
      [...list.querySelectorAll("header")].map((each) => each.textContent),
    ).toEqual(expect.arrayContaining([expect.stringContaining("Alice")]));
  });
});

describe("an HR team member", () => {
  const hannah = worker("Hannah Price"); // GB, Unallocated
  const emily = worker("Emily Carter"); // GB
  const covered = workers.filter(({ country }) => country === "GB");
  const asHr: Asking = { grants: hrTeamMemberOf(["GB"]) };
  const cobalt = accounts.find(({ id }) => id === emily.accountId)!;

  /** A Legal Entity and Pay group of the Account's, in Worker's Copies. */
  async function payGroupOf(accountId: string) {
    const [legalEntityId, payGroupId] = [newId(), newId()];
    const copied = { archived: false, version: 1 };
    await owner
      .insertInto("legalEntityCopies")
      .values({
        ...copied,
        id: legalEntityId,
        legalName: "Coverage Ltd",
        country: "GB",
        accountId,
      })
      .execute();
    await owner
      .insertInto("payGroupCopies")
      .values({
        ...copied,
        id: payGroupId,
        legalEntityId,
        name: "Coverage monthly",
      })
      .execute();
    return { legalEntityId, payGroupId };
  }

  it("lists the Workers their teams cover, an Unallocated one included, with no Add", async () => {
    renderAt("/", asHr);

    const list = await screen.findByRole("region", { name: "Workers" });
    const rows = within(within(list).getByRole("list")).getAllByRole("link");
    expect(rows).toHaveLength(covered.length);
    for (const { name } of covered) {
      expect(within(list).getByText(name)).toBeInTheDocument();
    }
    expect(covered).toContain(hannah);
    expect(screen.queryByRole("link", { name: "Add Worker" })).toBeNull();
  });

  it("is told their teams cover nobody, not that they may not use Worker", async () => {
    renderAt("/", { grants: hrTeamMemberOf([]) });

    expect(
      await screen.findByText(
        "Workers appear here once your HR teams cover them.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByText("No Workers yet")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Add a Worker" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Add Worker" })).toBeNull();
  });

  it("gets Not found for a Worker outside their coverage, on every page and action", async () => {
    for (const path of ["", "/changes", "/edit"]) {
      document.body.innerHTML = "";
      renderAt(`/workers/${sanne.id}${path}`, asHr);
      await notFound();
    }
    for (const refused of [
      editWith(sanne, { role: "Painter" }, asHr),
      archiveAction(sanne.id, "archive", asHr),
      notesAction({
        request: post(`/workers/${sanne.id}`, { text: "Hello" }),
        params: { id: sanne.id },
        context: requestContext(asHr),
      } as unknown as Parameters<typeof notesAction>[0]),
    ]) {
      await expect(refused).rejects.toMatchObject({ init: { status: 404 } });
    }
  });

  it("sees a covered Worker’s Account and Pay group as plain text", async () => {
    const { legalEntityId, payGroupId } = await payGroupOf(emily.accountId!);
    await editWith(emily, { payGroupId }, asAdministrator);
    onTestFinished(async () => {
      await editWith(emily, { payGroupId: "" }, asAdministrator);
    });
    for (const path of ["", "/changes"]) {
      document.body.innerHTML = "";
      renderAt(`/workers/${emily.id}${path}`, asHr);
      await screen.findByRole("heading", { name: emily.name });

      expect(pane()).toHaveTextContent(cobalt.name);
      expect(pane()).toHaveTextContent("Coverage monthly");
      const links = [...document.querySelectorAll("a")].map(
        (link) => link.getAttribute("href") ?? "",
      );
      for (const id of [emily.accountId!, legalEntityId, payGroupId]) {
        expect(links.filter((href) => href.includes(id))).toEqual([]);
      }
    }
  });

  it("changes a covered Worker’s details and email, with their Account, Pay group and dates read-only", async () => {
    renderAt(`/workers/${hannah.id}/edit`, asHr);
    await screen.findByRole("heading", { name: `Edit ${hannah.name}` });

    for (const label of [
      "Account",
      "Pay group",
      "Start date",
      "Leaving date",
    ]) {
      expect(field(label)).toHaveAttribute("readonly");
    }
    fireEvent.change(field("Role"), { target: { value: "Lead surveyor" } });
    fireEvent.change(field("Email"), {
      target: { value: "hannah@changed.test" },
    });
    fireEvent.click(within(pane()).getByRole("button", { name: /^Save/ }));

    expect(await screen.findByText("hannah@changed.test")).toBeInTheDocument();
    expect(within(pane()).getByText("Lead surveyor")).toBeInTheDocument();
    expect(await stored(hannah.id)).toMatchObject({
      email: "hannah@changed.test",
      accountId: null,
    });
  });

  it("adds a Note to a covered Worker", async () => {
    renderAt(`/workers/${hannah.id}`, asHr);
    fireEvent.change(
      await screen.findByRole("textbox", { name: "Add a Note" }),
      { target: { value: "Back from leave in May." } },
    );
    fireEvent.click(screen.getByRole("button", { name: "Add Note" }));

    expect(
      await within(
        await screen.findByRole("list", { name: "Notes" }),
      ).findByText("Back from leave in May."),
    ).toBeInTheDocument();
  });

  it("Archives and restores a covered Worker", async () => {
    await expect(
      archiveAction(hannah.id, "archive", asHr),
    ).resolves.toMatchObject({ status: 302 });
    expect((await stored(hannah.id)).archived).toBe(true);

    renderAt(`/workers/${hannah.id}`, asHr);
    await screen.findByRole("heading", { name: hannah.name });
    expect(actionsIn()).toEqual(["Restore"]);
    fireEvent.click(within(pane()).getByRole("button", { name: "Restore" }));

    await waitFor(() => expect(actionsIn()).toEqual(["Edit", "Archive"]));
    expect((await stored(hannah.id)).archived).toBe(false);
  });

  it("may not add a Worker, move one or choose their Pay group, on the server either", async () => {
    renderAt("/workers/new", asHr);
    await screen.findByRole("heading", { name: "Error 404" });
    await expect(addWith({ country: "GB" }, asHr)).rejects.toMatchObject({
      init: { status: 404 },
    });
    for (const accountId of [brightside.id, ""]) {
      await expect(editWith(emily, { accountId }, asHr)).rejects.toMatchObject({
        init: { status: 403 },
      });
    }

    const { payGroupId } = await payGroupOf(emily.accountId!);
    await expect(
      editWith(emily, { payGroupId, role: "Director" }, asHr),
    ).resolves.toMatchObject({ status: 302 });
    expect(
      await db
        .selectFrom("workers")
        .select(["accountId", "payGroupId", "role"])
        .where("id", "=", emily.id)
        .executeTakeFirstOrThrow(),
    ).toEqual({
      accountId: emily.accountId,
      payGroupId: null,
      role: "Director",
    });
  });

  describe("moving a covered Worker to another Country", () => {
    const daniel = worker("Daniel Okafor"); // GB
    const abroad = { country: "IE", region: "" };

    it("lands on the list once their teams no longer cover the Worker", async () => {
      // FGA's lagging reads still give what the save has just ended.
      const context = requestContext(asHr);
      const granted: Record<string, readonly string[]> = { ...asHr.grants };
      withFga(context, granted, { stale: asHr.grants });
      const leaving = createWorkerData(db, alice, memoryPublisher(), {
        write: async ({ deletes }) => {
          if (deletes.some(({ user }) => user === "coverage:GB")) {
            delete granted[`worker:${daniel.id}`];
          }
        },
      });
      context.set(workerDataContext, leaving);

      const response = (await editAction({
        request: post(
          `/workers/${daniel.id}/edit?q=da`,
          formOf(daniel, abroad),
        ),
        params: { id: daniel.id },
        context,
      } as unknown as Parameters<typeof editAction>[0])) as Response;

      expect(response.headers.get("Location")).toBe("/?q=da");
    });

    it("stays on the Worker’s page while another team covers them", async () => {
      const response = (await editWith(
        emily,
        abroad,
        asHr,
      )) as unknown as Response;

      expect(response.headers.get("Location")).toBe(`/workers/${emily.id}`);
    });
  });
});
