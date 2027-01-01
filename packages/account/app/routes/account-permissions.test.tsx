import { memoryPublisher } from "@poc/events/server";
import { withFga } from "@poc/fga/react-router.testing";
import { administratorGrants, type Grants, fakeWriter } from "@poc/fga/testing";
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
import { describe, expect, it } from "vitest";

import { accounts } from "../../db/seeded-accounts.ts";
import type { DB } from "../../db/types.ts";
import { accountDataContext, createAccountData } from "../data/accounts.server";
import {
  accountTeamMemberOf,
  memberOf,
  ownerOf,
  payrollManagerOf,
  workforceManagerOf,
} from "../test/fga";
import { TestRoot } from "../test/test-root";
import Account, {
  action as accountAction,
  loader as accountLoader,
} from "./account";
import AccountChanges, { loader as changesLoader } from "./account-changes";
import AccountEdit, {
  action as editAction,
  loader as editLoader,
} from "./account-edit";
import AccountNew, {
  action as newAction,
  loader as newLoader,
} from "./account-new";
import AccountLegalEntities, {
  loader as legalEntitiesLoader,
} from "./account-legal-entities";
import AccountNotes, { loader as notesLoader } from "./account-notes";
import AccountWorkers, { loader as workersLoader } from "./account-workers";
import Accounts, { loader as accountsLoader } from "./accounts";
import AccountsIndex from "./accounts-index";

// The tests Archive Accounts and edit them, so they get their own database.
const db = await testDb<DB>();

const seeded = (name: string) =>
  accounts.find((account) => account.name === name)!;
// Priya owns Acme and Granite; Tom owns Brightside.
const acme = seeded("Acme Construction");
const granite = seeded("Granite & Co");
const brightside = seeded("Brightside Homes");

const alice = {
  id: "auth0|alice",
  name: "Alice",
  email: "alice@example.com",
};

/** Alice's writes, as an Administrator's, made before a test renders. */
const asAlice = createAccountData(db, alice, memoryPublisher(), fakeWriter());

type Asking = { grants: Grants; stale?: Grants };

/**
 * A request's context for a User asking FGA with `grants`, as the root's
 * middleware leaves it. FGA alone decides what they may do, so they all
 * write as Alice.
 */
function requestContext({ grants, stale }: Asking) {
  const context = new RouterContextProvider();
  context.set(accountDataContext, asAlice);
  return withFga(context, grants, { stale });
}

const asAdministrator: Asking = { grants: administratorGrants() };
// Priya, who owns Acme and Granite.
const asOwner: Asking = { grants: ownerOf(acme.id, granite.id) };
// Tom, who owns only Brightside.
const asAnotherOwner: Asking = { grants: ownerOf(brightside.id) };
// Pam, a member of Acme and Brightside, who owns nothing.
const asMember: Asking = { grants: memberOf(acme.id, brightside.id) };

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
            Component: Accounts,
            loader: accountsLoader,
            children: [
              { index: true, Component: AccountsIndex },
              {
                path: "/accounts/new",
                Component: AccountNew,
                loader: newLoader,
                action: newAction,
              },
              {
                path: "/accounts/:id",
                Component: Account,
                loader: accountLoader,
                action: accountAction,
                children: [
                  {
                    index: true,
                    Component: AccountWorkers,
                    loader: workersLoader,
                  },
                  {
                    path: "legal-entities",
                    Component: AccountLegalEntities,
                    loader: legalEntitiesLoader,
                  },
                  {
                    path: "notes",
                    Component: AccountNotes,
                    loader: notesLoader,
                  },
                  {
                    path: "changes",
                    Component: AccountChanges,
                    loader: changesLoader,
                  },
                ],
              },
              {
                path: "/accounts/:id/edit",
                Component: AccountEdit,
                loader: editLoader,
                action: editAction,
              },
            ],
          },
        ],
      },
    ] as Parameters<typeof createRoutesStub>[0],
    requestContext(asking),
  );
  render(<Stub initialEntries={[url]} />);
}

const pane = () => screen.getByRole("region", { name: "Selected Account" });
/** The profile split's left pane, for a User with only one Account. */
const profile = () => screen.getByRole("complementary", { name: "Account" });
/** The Account's actions in its header (or `container`), in order. */
const actionsIn = (container = pane()) =>
  [...container.querySelectorAll("a, button")]
    .map((element) => element.textContent?.trim())
    .filter((name) => ["Edit", "Archive", "Restore"].includes(name ?? ""));

const post = (url: string, fields: Record<string, string>) =>
  new Request(`http://account.test${url}`, {
    method: "POST",
    body: new URLSearchParams(fields),
  });

/** Runs the Account page's action, as `asking`, with `intent`. */
const archiveAction = (id: string, intent: string, asking: Asking) =>
  accountAction({
    request: post(`/accounts/${id}`, { intent, name: "x" }),
    params: { id },
    context: requestContext(asking),
  } as unknown as Parameters<typeof accountAction>[0]);

/** The edit form's fields, as the Account `id` was seeded. */
const fieldsOf = (id: string) => {
  const account = accounts.find((each) => each.id === id)!;
  return {
    name: account.name,
    ownerEmail: account.ownerEmail,
    plan: account.plan,
    status: account.status,
    country: account.country,
    customerSince: account.customerSince,
    seats: String(account.seats),
  };
};

/** Runs the edit action, as `asking`, saving `fields` over the Account's. */
const editWith = (id: string, fields: Record<string, string>, asking: Asking) =>
  editAction({
    request: post(`/accounts/${id}/edit`, { ...fieldsOf(id), ...fields }),
    params: { id },
    context: requestContext(asking),
  } as unknown as Parameters<typeof editAction>[0]);

/** The Account `id` as it's stored now. */
const stored = (id: string) =>
  db
    .selectFrom("accounts")
    .select(["name", "ownerEmail", "archived"])
    .where("id", "=", id)
    .executeTakeFirstOrThrow();

describe("an Administrator", () => {
  it("may Edit and Archive an Account, and Add one", async () => {
    renderAt(`/accounts/${brightside.id}`, asAdministrator);
    await screen.findByRole("heading", { name: brightside.name });

    expect(actionsIn()).toEqual(["Edit", "Archive"]);
    expect(
      screen.getByRole("link", { name: "Add Account" }),
    ).toBeInTheDocument();
  });

  it("may change the Owner", async () => {
    renderAt(`/accounts/${brightside.id}/edit`, asAdministrator);
    await screen.findByRole("heading", { name: `Edit ${brightside.name}` });

    expect(within(pane()).getByLabelText("Owner email")).not.toHaveAttribute(
      "readonly",
    );
  });

  it("may Restore an Archived Account", async () => {
    const cobalt = seeded("Cobalt Facilities");
    await asAlice.archiveAccount(cobalt.id);
    renderAt(`/accounts/${cobalt.id}`, asAdministrator);
    await screen.findByRole("heading", { name: cobalt.name });

    expect(actionsIn()).toEqual(["Restore"]);
  });
});

describe("an Account's Owner", () => {
  it("may Edit their Account, but not Archive it, nor Add one", async () => {
    renderAt(`/accounts/${acme.id}`, asOwner);
    await screen.findByRole("heading", { name: acme.name });

    expect(actionsIn()).toEqual(["Edit"]);
    expect(
      screen.queryByRole("link", { name: "Add Account" }),
    ).not.toBeInTheDocument();
  });

  it("sees the Owner field read-only, and saves the rest", async () => {
    renderAt(`/accounts/${acme.id}/edit`, asOwner);
    await screen.findByRole("heading", { name: `Edit ${acme.name}` });
    const owner = within(pane()).getByLabelText("Owner email");

    expect(owner).toHaveAttribute("readonly");
    expect(owner).toHaveValue(acme.ownerEmail);
    expect(
      within(pane()).getByText("Only an Administrator can change the Owner"),
    ).toBeInTheDocument();

    fireEvent.change(within(pane()).getByLabelText("Seats"), {
      target: { value: "41" },
    });
    fireEvent.click(within(pane()).getByRole("button", { name: /^Save/ }));

    await screen.findByRole("heading", { name: acme.name });
    expect(within(pane()).getByText("41")).toBeInTheDocument();
  });

  it("is refused a change of Owner, which is saved nowhere", async () => {
    await expect(
      editWith(granite.id, { ownerEmail: "tomhughes@recipher.co.uk" }, asOwner),
    ).rejects.toMatchObject({ init: { status: 403 } });

    expect((await stored(granite.id)).ownerEmail).toBe(granite.ownerEmail);
  });

  it("is refused an Archive or a restore", async () => {
    await expect(
      archiveAction(granite.id, "archive", asOwner),
    ).rejects.toMatchObject({ init: { status: 403 } });
    expect((await stored(granite.id)).archived).toBe(false);
  });

  it("sees their Archived Account's badge, with no actions", async () => {
    const owned = seeded("Harbour Property Group");
    await asAlice.archiveAccount(owned.id);
    renderAt(`/accounts/${owned.id}`, { grants: ownerOf(owned.id) });
    await screen.findByRole("heading", { name: owned.name });

    // Their only Account, so it's in the profile split.
    expect(within(profile()).getByText("Archived")).toBeInTheDocument();
    expect(actionsIn(profile())).toEqual([]);
  });

  it("sees the Changes tab, with its Authors", async () => {
    await asAlice.archiveAccount(acme.id);
    await asAlice.restoreAccount(acme.id);
    renderAt(`/accounts/${acme.id}/changes`, asOwner);

    const list = await screen.findByRole("list", { name: "Changes" });
    expect(
      [...list.querySelectorAll("header")].map((each) => each.textContent),
    ).toEqual(expect.arrayContaining([expect.stringContaining("Alice")]));
  });

  it("may not open New, nor add an Account", async () => {
    renderAt("/accounts/new", asOwner);
    expect(
      await screen.findByRole("heading", { name: "Error 404" }),
    ).toBeInTheDocument();

    await expect(
      newAction({
        request: post("/accounts/new", { name: "Sneaky" }),
        params: {},
        context: requestContext(asOwner),
      } as unknown as Parameters<typeof newAction>[0]),
    ).rejects.toMatchObject({ init: { status: 404 } });
  });
});

describe("an Account member", () => {
  it("lists only the Accounts they're a member of", async () => {
    renderAt(`/accounts/${acme.id}`, asMember);
    await screen.findByRole("heading", { name: acme.name });

    const list = screen.getByRole("region", { name: "Accounts" });
    expect(within(list).getByText(acme.name)).toBeInTheDocument();
    expect(within(list).getByText(brightside.name)).toBeInTheDocument();
    expect(within(list).queryByText(granite.name)).not.toBeInTheDocument();
  });

  it("sees their Account's details with no actions, nor Add", async () => {
    renderAt(`/accounts/${acme.id}`, asMember);
    await screen.findByRole("heading", { name: acme.name });

    expect(actionsIn()).toEqual([]);
    expect(
      screen.queryByRole("link", { name: "Add Account" }),
    ).not.toBeInTheDocument();
    expect(
      within(pane()).getByText(`Owned by ${acme.ownerEmail}`),
    ).toBeInTheDocument();
  });

  it("sees its Notes with no form to add one", async () => {
    renderAt(`/accounts/${acme.id}/notes`, asMember);

    expect(
      await screen.findByRole("list", { name: "Notes" }),
    ).toBeInTheDocument();
    expect(screen.queryByLabelText("Add a Note")).not.toBeInTheDocument();
  });

  it("is turned back from its edit form, and refused an edit, which is saved nowhere", async () => {
    renderAt(`/accounts/${acme.id}/edit`, asMember);
    await screen.findByRole("heading", { name: acme.name });
    expect(
      screen.queryByRole("heading", { name: `Edit ${acme.name}` }),
    ).not.toBeInTheDocument();

    await expect(
      editWith(acme.id, { name: "Hijacked" }, asMember),
    ).rejects.toMatchObject({ init: { status: 403 } });
    expect((await stored(acme.id)).name).toBe(acme.name);
  });

  it("is refused an Archive", async () => {
    await expect(
      archiveAction(brightside.id, "archive", asMember),
    ).rejects.toMatchObject({ init: { status: 403 } });
    expect((await stored(brightside.id)).archived).toBe(false);
  });

  it("still sees an Archived Account by its address", async () => {
    const archived = seeded("Evergreen Maintenance");
    await asAlice.archiveAccount(archived.id);
    renderAt(`/accounts/${archived.id}`, { grants: memberOf(archived.id) });
    await screen.findByRole("heading", { name: archived.name });

    expect(within(profile()).getByText("Archived")).toBeInTheDocument();
    expect(actionsIn(profile())).toEqual([]);
  });

  it("gets Not found for an Account once they're removed from it", async () => {
    renderAt(`/accounts/${acme.id}`, { grants: memberOf(brightside.id) });

    expect(
      await screen.findByRole("heading", { name: "Error 404" }),
    ).toBeInTheDocument();
  });
});

/** The Account's tabs, by name. */
const tabNames = () =>
  within(screen.getByRole("navigation", { name: "Account" }))
    .getAllByRole("link")
    .map((link) => link.textContent);

describe("a Payroll manager", () => {
  const asPayrollManager: Asking = {
    grants: payrollManagerOf(acme.id, brightside.id),
  };

  it("sees no Workers tab, and opens the Account at its Legal Entities", async () => {
    renderAt(`/accounts/${acme.id}`, asPayrollManager);
    await screen.findByRole("heading", { name: acme.name });

    expect(tabNames()).not.toContain("Workers");
    expect(
      screen.queryByRole("list", { name: "Workers" }),
    ).not.toBeInTheDocument();
    expect(
      await screen.findByRole("link", { name: "Legal Entities" }),
    ).toHaveAttribute("aria-current", "page");
  });

  it("is sent from the Workers tab's loader, asked alone, to the Legal Entities tab", async () => {
    const response = await workersLoader({
      request: new Request(`http://account.test/accounts/${acme.id}?q=a`),
      params: { id: acme.id },
      context: requestContext(asPayrollManager),
    } as unknown as Parameters<typeof workersLoader>[0]).catch(
      (thrown: unknown) => thrown,
    );

    expect(response).toBeInstanceOf(Response);
    expect((response as Response).headers.get("Location")).toBe(
      `/accounts/${acme.id}/legal-entities?q=a`,
    );
  });
});

describe("a Workforce manager", () => {
  it("sees the Account's Workers tab, with Add", async () => {
    renderAt(`/accounts/${acme.id}`, {
      grants: workforceManagerOf(acme.id, brightside.id),
    });
    await screen.findByRole("heading", { name: acme.name });

    expect(tabNames()).toContain("Workers");
    expect(
      await screen.findByRole("list", { name: "Workers" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Add Worker" }),
    ).toBeInTheDocument();
    expect(actionsIn()).toEqual([]);
  });
});

describe("an Account team member", () => {
  // Adam's teams cover Acme and Brightside.
  const covering: Asking = {
    grants: accountTeamMemberOf(acme.id, brightside.id),
  };

  it("lists the Accounts their teams cover, and may Edit one, but not Archive it, nor Add one", async () => {
    renderAt(`/accounts/${acme.id}`, covering);
    await screen.findByRole("heading", { name: acme.name });

    const list = within(screen.getByRole("region", { name: "Accounts" }));
    expect(list.getByText(acme.name)).toBeInTheDocument();
    expect(list.getByText(brightside.name)).toBeInTheDocument();
    expect(list.queryByText(granite.name)).not.toBeInTheDocument();
    expect(actionsIn()).toEqual(["Edit"]);
    expect(
      screen.queryByRole("link", { name: "Add Account" }),
    ).not.toBeInTheDocument();
  });

  it("is told so when their teams cover none", async () => {
    renderAt("/", { grants: accountTeamMemberOf() });

    expect(
      await screen.findByText(
        "Accounts appear here once your Account teams cover them.",
      ),
    ).toBeInTheDocument();
  });

  it("sees no Workers tab nor any Worker, and opens the Account at its Legal Entities", async () => {
    renderAt(`/accounts/${acme.id}`, covering);

    expect(
      await screen.findByRole("list", { name: "Legal Entities" }),
    ).toBeInTheDocument();
    expect(tabNames()).toEqual([
      "Legal Entities",
      "Holidays",
      "Notes",
      "Account members",
      "Changes",
    ]);
    expect(
      screen.queryByRole("list", { name: "Workers" }),
    ).not.toBeInTheDocument();
  });

  it("saves an edit, with the Owner read-only", async () => {
    renderAt(`/accounts/${brightside.id}/edit`, covering);
    await screen.findByRole("heading", { name: `Edit ${brightside.name}` });
    expect(within(pane()).getByLabelText("Owner email")).toHaveAttribute(
      "readonly",
    );

    fireEvent.change(within(pane()).getByLabelText("Seats"), {
      target: { value: "77" },
    });
    fireEvent.click(within(pane()).getByRole("button", { name: /^Save/ }));

    await screen.findByRole("heading", { name: brightside.name });
    expect(within(pane()).getByText("77")).toBeInTheDocument();
  });

  it("is refused a change of Owner, an Archive and a new Account, which save nothing", async () => {
    await expect(
      editWith(
        brightside.id,
        { ownerEmail: "priyashah@recipher.co.uk" },
        covering,
      ),
    ).rejects.toMatchObject({ init: { status: 403 } });
    await expect(
      archiveAction(brightside.id, "archive", covering),
    ).rejects.toMatchObject({ init: { status: 403 } });
    await expect(
      newAction({
        request: post("/accounts/new", { name: "Sneaky" }),
        params: {},
        context: requestContext(covering),
      } as unknown as Parameters<typeof newAction>[0]),
    ).rejects.toMatchObject({ init: { status: 404 } });

    expect(await stored(brightside.id)).toMatchObject({
      ownerEmail: brightside.ownerEmail,
      archived: false,
    });
  });

  it("gets Not found for an Account outside their coverage, and for a change to it", async () => {
    renderAt(`/accounts/${granite.id}`, covering);
    expect(
      await screen.findByRole("heading", { name: "Error 404" }),
    ).toBeInTheDocument();

    await expect(
      editWith(granite.id, { name: "Hijacked" }, covering),
    ).rejects.toMatchObject({ init: { status: 404 } });
    expect((await stored(granite.id)).name).toBe(granite.name);
  });

  it("goes back to the list once their edit moves the Account out of their coverage", async () => {
    const grants = accountTeamMemberOf(acme.id, brightside.id);
    // FGA stops covering Brightside as its new Country's link is drained.
    const writer = fakeWriter();
    const moving = createAccountData(db, alice, memoryPublisher(), {
      write: async (changes) => {
        await writer.write(changes);
        delete grants[`account:${brightside.id}`];
      },
    });
    const context = requestContext({ grants });
    context.set(accountDataContext, moving);

    const response = await editAction({
      request: post(`/accounts/${brightside.id}/edit?q=b`, {
        ...fieldsOf(brightside.id),
        country: "FR",
        region: "",
      }),
      params: { id: brightside.id },
      context,
    } as unknown as Parameters<typeof editAction>[0]);

    expect((response as Response).headers.get("Location")).toBe("/?q=b");
    expect((await asAlice.findAccount(brightside.id))?.country).toBe("FR");
  });
});

describe("another Account Owner", () => {
  it.each([
    ["the Account's page", `/accounts/${acme.id}`],
    ["its Notes", `/accounts/${acme.id}/notes`],
    ["its Changes", `/accounts/${acme.id}/changes`],
    ["its edit form", `/accounts/${acme.id}/edit`],
  ])("gets Not found for %s", async (_, url) => {
    renderAt(url, asAnotherOwner);

    expect(
      await screen.findByRole("heading", { name: "Error 404" }),
    ).toBeInTheDocument();
  });

  it("gets Not found for an Archived Account they don't own", async () => {
    const other = seeded("Dunmore Estates");
    await asAlice.archiveAccount(other.id);
    renderAt(`/accounts/${other.id}`, asAnotherOwner);

    expect(
      await screen.findByRole("heading", { name: "Error 404" }),
    ).toBeInTheDocument();
  });

  it("gets Not found for each loader asked alone, as `?_routes=` asks", async () => {
    const args = {
      request: new Request(`http://account.test/accounts/${acme.id}`),
      params: { id: acme.id },
      context: requestContext(asAnotherOwner),
    };
    const loaders = [
      accountLoader,
      workersLoader,
      notesLoader,
      changesLoader,
      editLoader,
    ] as unknown as ((args: unknown) => Promise<unknown>)[];
    for (const loader of loaders) {
      await expect(loader(args)).rejects.toMatchObject({
        init: { status: 404 },
      });
    }
  });

  it("gets Not found for every change to it, which saves nothing", async () => {
    await expect(
      archiveAction(acme.id, "archive", asAnotherOwner),
    ).rejects.toMatchObject({ init: { status: 404 } });
    await expect(
      editWith(acme.id, { name: "Hijacked" }, asAnotherOwner),
    ).rejects.toMatchObject({ init: { status: 404 } });

    expect(await stored(acme.id)).toMatchObject({
      name: acme.name,
      archived: false,
    });
  });
});

describe("after the Owner changed, while FGA's reads lag", () => {
  // Priya handed Granite on: FGA's reads still say she owns it.
  const former: Asking = { grants: {}, stale: ownerOf(granite.id) };

  it("refuses the former Owner's edit, asking FGA with HIGHER_CONSISTENCY", async () => {
    renderAt(`/accounts/${granite.id}/edit`, former);
    await screen.findByRole("heading", { name: `Edit ${granite.name}` });

    fireEvent.change(within(pane()).getByLabelText("Name"), {
      target: { value: "Granite Mine" },
    });
    fireEvent.click(within(pane()).getByRole("button", { name: /^Save/ }));

    expect(
      await screen.findByRole("heading", { name: "Error 404" }),
    ).toBeInTheDocument();
    await waitFor(async () =>
      expect((await stored(granite.id)).name).toBe(granite.name),
    );
  });
});
