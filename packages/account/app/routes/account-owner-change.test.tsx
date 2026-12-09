import type { OwningAppEvent } from "@poc/events";
import { memoryPublisher, type MemoryPublisher } from "@poc/events/server";
import { withFga } from "@poc/fga/react-router.testing";
import { administratorGrants, fakeWriter, type Grants } from "@poc/fga/testing";
import { testDb } from "@poc/db/testing";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { createRoutesStub, RouterContextProvider } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { accounts } from "../../db/seeded-accounts.ts";
import type { DB } from "../../db/types.ts";
import { accountDataContext, createAccountData } from "../data/accounts.server";
import { emailChangeOffered } from "../lib/email-change.server";
import { ownerOf } from "../test/fga";
import { overTheNetwork, withServer } from "../test/server-action";
import { TestRoot } from "../test/test-root";
import { expectNoToast } from "../test/toasts";
import Account, { loader as accountLoader } from "./account";
import AccountEdit, {
  action as editAction,
  clientAction as editClientAction,
  loader as editLoader,
} from "./account-edit";
import AccountWorkers, { loader as workersLoader } from "./account-workers";

// The tests change Accounts' Owners, so they get their own database.
const db = await testDb<DB>();
const owner = await testDb<DB>({ owner: true });

const seeded = (name: string) =>
  accounts.find((account) => account.name === name)!;

const alice = {
  id: "auth0|alice",
  name: "Alice",
  email: "alice@example.com",
};

/** Every field of `account`, as its edit form submits them unchanged. */
function formOf(account: (typeof accounts)[number]) {
  return {
    name: account.name,
    ownerEmail: account.ownerEmail,
    plan: account.plan,
    status: account.status,
    country: account.country,
    customerSince: account.customerSince,
    seats: String(account.seats),
  };
}

/** The Account with `id` as it is now. */
const current = (id: string) =>
  owner
    .selectFrom("accounts")
    .selectAll()
    .where("id", "=", id)
    .executeTakeFirstOrThrow();

/** The ids of the Changes in the History of the Account with `id`. */
const historyOf = (id: string) =>
  owner
    .selectFrom("history")
    .select("id")
    .where("recordId", "=", id)
    .orderBy("id")
    .execute();

let publisher: MemoryPublisher<OwningAppEvent>;

beforeEach(() => {
  publisher = memoryPublisher();
});

afterEach(() => {
  vi.unstubAllEnvs();
});

/** A request's context, as the root middleware leaves it, for `grants`. */
function requestContext(grants: Grants = administratorGrants()) {
  const context = new RouterContextProvider();
  context.set(
    accountDataContext,
    createAccountData(db, alice, publisher, fakeWriter()),
  );
  return withFga(context, grants);
}

/** Posts `fields` to the edit action of the Account `id`, as Alice with `grants`. */
function edit(
  id: string,
  fields: Record<string, string>,
  grants: Grants = administratorGrants(),
) {
  return editAction({
    request: new Request(`http://account.test/accounts/${id}/edit`, {
      method: "POST",
      body: new URLSearchParams(fields),
    }),
    params: { id },
    context: requestContext(grants),
  } as unknown as Parameters<typeof editAction>[0]);
}

const detailTypes = () => publisher.published.map((event) => event.detailType);

/** The `Email change requested` published, if one was. */
const requested = () =>
  publisher.published.find(
    (event) => event.detailType === "Email change requested",
  );

describe("on a stage that offers Email change", () => {
  beforeEach(() => {
    vi.stubEnv("EMAIL_CHANGE_OFFERED", "true");
  });

  it("Same person keeps the Owner email, saves the other fields, and asks for an Email change by the User", async () => {
    const acme = seeded("Acme Construction");

    const response = (await edit(acme.id, {
      ...formOf(acme),
      name: "Acme Building",
      ownerEmail: " Priya.New@X.test ",
      ownerChange: "samePerson",
    })) as Response;

    expect(response.status).toBe(302);
    expect(await current(acme.id)).toMatchObject({
      name: "Acme Building",
      ownerEmail: acme.ownerEmail,
    });
    expect(detailTypes().sort()).toEqual([
      "Account changed",
      "Email change requested",
    ]);
    expect(requested()).toEqual({
      source: "poc.account",
      detailType: "Email change requested",
      detail: {
        id: expect.stringMatching(/^[0-9A-Z]{26}$/),
        record: { kind: "account", id: acme.id },
        oldEmail: acme.ownerEmail,
        newEmail: "Priya.New@X.test",
        by: alice,
      },
    });
  });

  it("Same person with only the email changed asks for an Email change, changing nothing and leaving no History", async () => {
    const brightside = seeded("Brightside Homes");
    const before = await current(brightside.id);
    const history = await historyOf(brightside.id);

    await edit(brightside.id, {
      ...formOf(brightside),
      ownerEmail: "tom.new@x.test",
      ownerChange: "samePerson",
    });

    expect(await current(brightside.id)).toEqual(before);
    expect(detailTypes()).toEqual(["Email change requested"]);
    expect(await historyOf(brightside.id)).toEqual(history);
  });

  it("New Owner saves the email and announces Account changed, as without the dialog", async () => {
    const cobalt = seeded("Cobalt Facilities");

    await edit(cobalt.id, {
      ...formOf(cobalt),
      ownerEmail: "someone.else@x.test",
      ownerChange: "newOwner",
    });

    expect(await current(cobalt.id)).toMatchObject({
      ownerEmail: "someone.else@x.test",
    });
    expect(detailTypes()).toEqual(["Account changed"]);
  });

  it("rejects a changed email submitted with no choice, saving nothing", async () => {
    const dunmore = seeded("Dunmore Estates");
    const before = await current(dunmore.id);

    await expect(
      edit(dunmore.id, { ...formOf(dunmore), ownerEmail: "x@x.test" }),
    ).rejects.toEqual(expect.objectContaining({ init: { status: 400 } }));
    expect(await current(dunmore.id)).toEqual(before);
    expect(detailTypes()).toEqual([]);
  });

  it("needs no choice when the email is the same but for case and spaces", async () => {
    const evergreen = seeded("Evergreen Maintenance");

    const response = (await edit(evergreen.id, {
      ...formOf(evergreen),
      name: "Evergreen FM",
      ownerEmail: ` ${evergreen.ownerEmail.toUpperCase()} `,
    })) as Response;

    expect(response.status).toBe(302);
    expect(detailTypes()).toEqual(["Account changed"]);
  });

  it("refuses Same person, 403, to a User who may not change the Owner", async () => {
    const fairway = seeded("Fairway Lettings");

    await expect(
      edit(
        fairway.id,
        {
          ...formOf(fairway),
          ownerEmail: "x@x.test",
          ownerChange: "samePerson",
        },
        ownerOf(fairway.id),
      ),
    ).rejects.toEqual(expect.objectContaining({ init: { status: 403 } }));
    expect(detailTypes()).toEqual([]);
  });
});

describe("on a stage that doesn't offer Email change", () => {
  it("ignores Same person and saves the email, making a New Owner", async () => {
    const harbour = seeded("Harbour Property Group");

    await edit(harbour.id, {
      ...formOf(harbour),
      ownerEmail: "new.owner@x.test",
      ownerChange: "samePerson",
    });

    expect(await current(harbour.id)).toMatchObject({
      ownerEmail: "new.owner@x.test",
    });
    expect(detailTypes()).toEqual(["Account changed"]);
  });
});

describe("emailChangeOffered", () => {
  it("is on where infra says so, and on a dev server for the Owners e2e lists", () => {
    const listed = { POC_EMAIL_CHANGE_FOR: "ivy@example.com, Kit@Example.com" };

    expect(
      emailChangeOffered("a@x.test", {
        env: { EMAIL_CHANGE_OFFERED: "true" },
        dev: false,
      }),
    ).toBe(true);
    expect(emailChangeOffered("a@x.test", { env: {}, dev: true })).toBe(false);
    expect(
      emailChangeOffered(" KIT@example.com", { env: listed, dev: true }),
    ).toBe(true);
    expect(
      emailChangeOffered("kit@example.com", { env: listed, dev: false }),
    ).toBe(false);
    expect(
      emailChangeOffered("a@x.test", {
        env: { EMAIL_CHANGE_OFFERED: "false" },
        dev: false,
      }),
    ).toBe(false);
  });
});

/** Renders the edit page of the Account `id`, as an Administrator. */
function renderEdit(id: string) {
  const Stub = createRoutesStub(
    [
      {
        Component: TestRoot,
        ErrorBoundary: () => <h1>Error page</h1>,
        children: [
          {
            path: "/accounts/:id",
            Component: Account,
            // Slow, so the form sees its redirect load here.
            loader: overTheNetwork(accountLoader),
            children: [
              { index: true, Component: AccountWorkers, loader: workersLoader },
            ],
          },
          {
            path: "/accounts/:id/edit",
            Component: AccountEdit,
            loader: editLoader,
            action: withServer(editClientAction, editAction),
          },
        ],
      },
    ] as unknown as Parameters<typeof createRoutesStub>[0],
    requestContext(),
  );
  render(<Stub initialEntries={[`/accounts/${id}/edit`]} />);
}

const ownerEmailField = () => screen.getByLabelText("Owner email");

/** Opens the Account `id`'s edit form, types `email` as its Owner's, and saves. */
async function changeOwnerEmail(id: string, email: string) {
  renderEdit(id);
  await screen.findByRole("heading", { name: /^Edit / });
  fireEvent.change(ownerEmailField(), { target: { value: email } });
  fireEvent.click(screen.getByRole("button", { name: /^Save/ }));
}

describe("the edit form, where Email change is offered", () => {
  beforeEach(() => {
    vi.stubEnv("EMAIL_CHANGE_OFFERED", "true");
  });

  it("asks New Owner or Same person before saving a changed Owner email, and Cancel goes back to the form as typed", async () => {
    const fairway = seeded("Fairway Lettings");
    const before = await current(fairway.id);

    await changeOwnerEmail(fairway.id, "fairway.new@x.test");

    const dialog = await screen.findByRole("dialog", {
      name: "New Owner or the same person?",
    });
    expect(dialog).toHaveTextContent(
      `New Owner: fairway.new@x.test becomes the Owner. ${fairway.ownerEmail} keeps their sign-in.`,
    );
    expect(dialog).toHaveTextContent(
      `Same person: ${fairway.ownerEmail}’s email changes to fairway.new@x.test everywhere, once they confirm it from fairway.new@x.test. If ${fairway.ownerEmail} was never right, choose New Owner.`,
    );

    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(ownerEmailField()).toHaveValue("fairway.new@x.test");
    expect(await current(fairway.id)).toEqual(before);
    await expectNoToast();
  });

  it("Same person saves, keeping the Owner email, and a toast says a link was sent for the User to confirm", async () => {
    const granite = seeded("Granite & Co");

    await changeOwnerEmail(granite.id, "priya.shah@x.test");
    fireEvent.click(
      within(await screen.findByRole("dialog")).getByRole("button", {
        name: "Same person",
      }),
    );

    expect(await screen.findByRole("status")).toHaveTextContent(
      "Saved Granite & Co. A link was sent to priya.shah@x.test: their email changes once they confirm it.",
    );
    expect(
      await screen.findByText(`Owned by ${granite.ownerEmail}`),
    ).toBeInTheDocument();
    expect(requested()?.detail).toMatchObject({
      oldEmail: granite.ownerEmail,
      newEmail: "priya.shah@x.test",
    });
  });

  it("New Owner saves the new email as the Owner", async () => {
    const dunmore = seeded("Dunmore Estates");

    await changeOwnerEmail(dunmore.id, "dunmore.owner@x.test");
    fireEvent.click(
      within(await screen.findByRole("dialog")).getByRole("button", {
        name: "New Owner",
      }),
    );

    expect(await screen.findByRole("status")).toHaveTextContent(
      "Saved Dunmore Estates",
    );
    expect(
      await screen.findByText("Owned by dunmore.owner@x.test"),
    ).toBeInTheDocument();
    expect(requested()).toBeUndefined();
  });

  it("saves without asking when the Owner email is unchanged but for case", async () => {
    const fairway = seeded("Fairway Lettings");

    await changeOwnerEmail(fairway.id, fairway.ownerEmail.toUpperCase());

    expect(await screen.findByRole("status")).toHaveTextContent(
      "Saved Fairway Lettings",
    );
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});

describe("the edit form, where Email change isn't offered", () => {
  it("saves a changed Owner email without asking, making a New Owner", async () => {
    const evergreen = seeded("Evergreen Maintenance");

    await changeOwnerEmail(evergreen.id, "evergreen.owner@x.test");

    expect(await screen.findByRole("status")).toHaveTextContent(
      "Saved Evergreen FM",
    );
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(
      await screen.findByText("Owned by evergreen.owner@x.test"),
    ).toBeInTheDocument();
  });
});
