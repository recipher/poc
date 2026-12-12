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
import { createRoutesStub, RouterContextProvider } from "react-router";
import { describe, expect, it } from "vitest";

import type { DB } from "../../db/types.ts";
import type { AccountInput } from "../data/account-input.server";
import { accountDataContext, createAccountData } from "../data/accounts.server";
import { ownerOf } from "../test/fga";
import { TestRoot } from "../test/test-root";
import { withServer } from "../test/server-action";
import Account, { loader as accountLoader } from "./account";
import AccountMembers, {
  action as membersAction,
  clientAction as membersClientAction,
  loader as membersLoader,
} from "./account-members";
import Accounts, { loader as accountsLoader } from "./accounts";
import AccountsIndex from "./accounts-index";

// The tests add Accounts and members, so they get their own database.
const db = await testDb<DB>();

const alice = { id: "auth0|alice", name: "Alice", email: "alice@example.com" };
const asAlice = createAccountData(db, alice, memoryPublisher(), fakeWriter());

let added = 0;

/** Adds an Account owned on `novak.test`, by Alice, and resolves to its id. */
async function addAccount(input: Partial<AccountInput> = {}) {
  added += 1;
  const account = await asAlice.addAccount({
    name: `Novak ${added}`,
    ownerEmail: "mia@novak.test",
    plan: "Team",
    status: "Trial",
    country: "GB",
    region: null,
    customerSince: "2026-02-02",
    seats: 5,
    ...input,
  });
  if (!account.ok) throw new Error("Couldn't add the Account");
  return account.value.id;
}

/** A request's context for a User asking FGA with `grants`. */
function requestContext(grants?: Grants) {
  const context = new RouterContextProvider();
  context.set(accountDataContext, asAlice);
  return withFga(context, grants);
}

/** An Owner's grants on `id`, as the model gives them. */
const managerOf = (id: string): Grants => ({
  ...ownerOf(id),
  [`account:${id}`]: ["can_view", "can_edit", "can_manage_members"],
});

/** An Account member's grants on `id`: they may only view it. */
const memberOf = (id: string): Grants => ({
  "app:account": ["can_view"],
  [`account:${id}`]: ["can_view"],
});

/** Renders the App at `url`, as an Administrator unless given `grants`. */
function renderAt(url: string, grants?: Grants) {
  const Stub = createRoutesStub(
    [
      {
        Component: TestRoot,
        ErrorBoundary: () => <h1>Error page</h1>,
        children: [
          {
            Component: Accounts,
            loader: accountsLoader,
            children: [
              { index: true, Component: AccountsIndex },
              {
                path: "/accounts/:id",
                Component: Account,
                loader: accountLoader,
                children: [
                  {
                    path: "members",
                    Component: AccountMembers,
                    loader: membersLoader,
                    action: withServer(membersClientAction, membersAction),
                  },
                ],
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

/** Each member shown, top to bottom: their email, then their roles. */
async function members() {
  const list = await screen.findByRole("list", { name: "Members" });
  return within(list)
    .getAllByRole("listitem")
    .map((item) => [
      item.querySelector("span")!.textContent,
      ...within(item)
        .queryAllByText(/manager$/, { selector: "[data-slot=badge]" })
        .map((badge) => badge.textContent),
    ]);
}

const emailField = () => screen.getByRole("textbox", { name: "Add a member" });
const addForm = () => screen.queryByRole("textbox", { name: "Add a member" });

/** Adds `email` with `roles`, by the form. */
function addByForm(email: string, roles: string[]) {
  fireEvent.change(emailField(), { target: { value: email } });
  const form = emailField().closest("form")!;
  for (const role of roles) {
    fireEvent.click(within(form).getByRole("checkbox", { name: role }));
  }
  fireEvent.click(screen.getByRole("button", { name: "Add member" }));
}

/** The action, as `grants`' User, posting `fields`. */
const post = (id: string, fields: [string, string][], grants?: Grants) =>
  membersAction({
    request: new Request(`http://account.test/accounts/${id}/members`, {
      method: "POST",
      body: new URLSearchParams([["name", "Novak"], ...fields]),
    }),
    params: { id },
    context: requestContext(grants),
  } as unknown as Parameters<typeof membersAction>[0]);

describe("an Account's Members tab", () => {
  it("says “No members yet.” when there are none", async () => {
    const id = await addAccount();
    renderAt(`/accounts/${id}/members`);

    expect(await screen.findByRole("note")).toHaveTextContent(
      "No members yet.",
    );
  });

  it("lets its Owner add a member with their roles", async () => {
    const id = await addAccount();
    renderAt(`/accounts/${id}/members`, managerOf(id));
    await screen.findByText("No members yet.");

    addByForm(" Pam@Novak.test ", ["Payroll manager", "Workforce manager"]);

    await waitFor(async () =>
      expect(await members()).toEqual([
        ["pam@novak.test", "Payroll manager", "Workforce manager"],
      ]),
    );
    expect(emailField()).toHaveValue("");
  });

  it("refuses an email off the Owner's domain, saying which domain, and keeps what was typed", async () => {
    const id = await addAccount();
    renderAt(`/accounts/${id}/members`, managerOf(id));
    await screen.findByText("No members yet.");

    addByForm("pam@elsewhere.test", ["Payroll manager"]);

    expect(
      await screen.findByText(
        "Enter an email on the owner’s domain, novak.test",
      ),
    ).toBeInTheDocument();
    expect(emailField()).toHaveValue("pam@elsewhere.test");
    expect(await asAlice.listMembers(id)).toEqual([]);
  });

  it("asks for a role before sending anything", async () => {
    const id = await addAccount();
    renderAt(`/accounts/${id}/members`, managerOf(id));
    await screen.findByText("No members yet.");

    addByForm("pam@novak.test", []);

    expect(
      await screen.findByText("Choose at least one role"),
    ).toBeInTheDocument();
    expect(await asAlice.listMembers(id)).toEqual([]);
  });

  it("changes a member's roles, and removes them", async () => {
    const id = await addAccount();
    await asAlice.addMember(id, {
      email: "pam@novak.test",
      roles: ["payroll_manager"],
    });
    renderAt(`/accounts/${id}/members`, managerOf(id));
    const controls = within(
      await screen.findByRole("form", { name: "pam@novak.test’s roles" }),
    );

    fireEvent.click(
      controls.getByRole("checkbox", { name: "Workforce manager" }),
    );
    fireEvent.click(controls.getByRole("button", { name: "Save roles" }));

    await waitFor(async () =>
      expect(await members()).toEqual([
        ["pam@novak.test", "Payroll manager", "Workforce manager"],
      ]),
    );

    fireEvent.click(
      within(
        screen.getByRole("form", { name: "pam@novak.test’s roles" }),
      ).getByRole("button", { name: "Remove" }),
    );

    expect(await screen.findByText("No members yet.")).toBeInTheDocument();
    expect(await asAlice.listMembers(id)).toEqual([]);
  });

  it("shows a member the members, with no controls, and refuses their changes", async () => {
    const id = await addAccount();
    await asAlice.addMember(id, {
      email: "pam@novak.test",
      roles: ["payroll_manager"],
    });
    renderAt(`/accounts/${id}/members`, memberOf(id));

    expect(await members()).toEqual([["pam@novak.test", "Payroll manager"]]);
    expect(addForm()).toBeNull();
    expect(screen.queryByRole("button", { name: "Remove" })).toBeNull();
    await expect(
      post(
        id,
        [
          ["intent", "add"],
          ["email", "wes@novak.test"],
          ["roles", "workforce_manager"],
        ],
        memberOf(id),
      ),
    ).rejects.toMatchObject({ init: { status: 403 } });
    await expect(
      post(
        id,
        [
          ["intent", "remove"],
          ["email", "pam@novak.test"],
        ],
        memberOf(id),
      ),
    ).rejects.toMatchObject({ init: { status: 403 } });
    expect(await asAlice.listMembers(id)).toHaveLength(1);
  });

  it("asks FGA with HIGHER_CONSISTENCY before a change, refusing a former Owner", async () => {
    const id = await addAccount();
    const stale = managerOf(id);
    const context = withFga(new RouterContextProvider(), memberOf(id), {
      stale,
    });
    context.set(accountDataContext, asAlice);

    await expect(
      membersAction({
        request: new Request(`http://account.test/accounts/${id}/members`, {
          method: "POST",
          body: new URLSearchParams([
            ["intent", "add"],
            ["email", "wes@novak.test"],
            ["roles", "workforce_manager"],
          ]),
        }),
        params: { id },
        context,
      } as unknown as Parameters<typeof membersAction>[0]),
    ).rejects.toMatchObject({ init: { status: 403 } });
  });

  it("shows an Archived Account's members with no controls, and changes nothing", async () => {
    const id = await addAccount();
    await asAlice.addMember(id, {
      email: "pam@novak.test",
      roles: ["payroll_manager"],
    });
    await asAlice.archiveAccount(id);
    renderAt(`/accounts/${id}/members`, managerOf(id));

    expect(await members()).toEqual([["pam@novak.test", "Payroll manager"]]);
    expect(addForm()).toBeNull();
    expect(
      await post(id, [
        ["intent", "remove"],
        ["email", "pam@novak.test"],
      ]),
    ).toEqual({ archived: expect.stringMatching(/^Novak/) });
    expect(await asAlice.listMembers(id)).toHaveLength(1);
  });
});
