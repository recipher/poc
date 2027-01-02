import { memoryPublisher } from "@poc/events/server";
import { withFga } from "@poc/fga/react-router.testing";
import { fakeAsker, fakeWriter, type Grants } from "@poc/fga/testing";
import { testDb } from "@poc/db/testing";
import { networkFailure, withServer } from "@poc/ui/react-router.testing";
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
import {
  accountDataContext,
  askerForContext,
  createAccountData,
} from "../data/accounts.server";
import { accountTeamMemberOf, memberOf, ownerOf } from "../test/fga";
import { TestRoot } from "../test/test-root";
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
  if (!account.ok) throw new Error("Couldn’t add the Account");
  return account.value.id;
}

/** In an Account team that covers every Account here, as FGA says. */
const colleague = "ann@novak.test";

/** A request's context for a User asking FGA with `grants`. */
function requestContext(grants?: Grants) {
  const context = new RouterContextProvider();
  context.set(accountDataContext, asAlice);
  context.set(askerForContext, (email) => {
    const asker = fakeAsker();
    asker.check = async (_, relation) =>
      email === colleague && relation === "covered_by_account_team";
    return asker;
  });
  return withFga(context, grants);
}

/** An Owner's grants on `id`, as the model gives them. */
const managerOf = (id: string): Grants => ({
  ...ownerOf(id),
  [`account:${id}`]: ["can_view", "can_edit", "can_manage_members"],
});

/** Renders the App at `url`, as an Administrator unless given `grants`. */
function renderAt(url: string, grants?: Grants, server?: () => never) {
  const Stub = createRoutesStub(
    [
      {
        HydrateFallback: () => null,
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
                    action: withServer(
                      membersClientAction,
                      server ?? membersAction,
                    ),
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
  const list = await screen.findByRole("list", { name: "Account members" });
  return within(list)
    .getAllByRole("listitem")
    .map((item) => [
      item.querySelector("span")!.textContent,
      ...within(item)
        .queryAllByText(/manager$/, { selector: "[data-slot=badge]" })
        .map((badge) => badge.textContent),
    ]);
}

const emailField = () =>
  screen.getByRole("textbox", { name: "Add an Account member" });
const addForm = () =>
  screen.queryByRole("textbox", { name: "Add an Account member" });

/** Adds `email` with `roles`, by the form. */
function addByForm(email: string, roles: string[]) {
  fireEvent.change(emailField(), { target: { value: email } });
  const form = emailField().closest("form")!;
  for (const role of roles) {
    fireEvent.click(within(form).getByRole("switch", { name: role }));
  }
  fireEvent.click(screen.getByRole("button", { name: "Add member" }));
}

/** Picks `item` from `email`'s menu. */
async function openMenu(email: string, item: string) {
  const trigger = await screen.findByRole("button", {
    name: `Actions for ${email}`,
  });
  // Radix opens its menu on a pointer down, or a key.
  fireEvent.keyDown(trigger, { key: "Enter" });
  fireEvent.click(await screen.findByRole("menuitem", { name: item }));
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

describe("an Account's Account members tab", () => {
  it("says “No Account members yet” when there are none", async () => {
    const id = await addAccount();
    renderAt(`/accounts/${id}/members`);

    expect(
      await screen.findByText("No Account members yet"),
    ).toBeInTheDocument();
  });

  it.each([
    ["its Owner", managerOf],
    ["an Account team member who covers it", accountTeamMemberOf],
  ])("lets %s add a member with their roles", async (_, grantsOn) => {
    const id = await addAccount();
    renderAt(`/accounts/${id}/members`, grantsOn(id));
    await screen.findByText("No Account members yet");

    addByForm(" Pam@Novak.test ", ["Payroll manager", "Workforce manager"]);

    await waitFor(async () =>
      expect(await members()).toEqual([
        ["pam@novak.test", "Payroll manager", "Workforce manager"],
      ]),
    );
    expect(emailField()).toHaveValue("");
  });

  it.each([
    ["its Owner", managerOf],
    ["an Account team member who covers it", accountTeamMemberOf],
  ])(
    "lets %s make someone an HR manager, and give and take away the role beside another",
    async (_, grantsOn) => {
      const id = await addAccount();
      renderAt(`/accounts/${id}/members`, grantsOn(id));
      await screen.findByText("No Account members yet");

      addByForm("hope@novak.test", ["HR manager"]);
      await waitFor(async () =>
        expect(await members()).toEqual([["hope@novak.test", "HR manager"]]),
      );

      await openMenu("hope@novak.test", "Change roles");
      const roles = within(
        await screen.findByRole("group", { name: "hope@novak.test’s roles" }),
      );
      fireEvent.click(roles.getByRole("switch", { name: "Workforce manager" }));
      await waitFor(async () =>
        expect(await members()).toEqual([
          ["hope@novak.test", "Workforce manager", "HR manager"],
        ]),
      );

      fireEvent.click(roles.getByRole("switch", { name: "HR manager" }));
      await waitFor(async () =>
        expect(await members()).toEqual([
          ["hope@novak.test", "Workforce manager"],
        ]),
      );
    },
  );

  it("refuses an email off the Owner's domain, saying which domain, and keeps what was typed", async () => {
    const id = await addAccount();
    renderAt(`/accounts/${id}/members`, managerOf(id));
    await screen.findByText("No Account members yet");

    addByForm("pam@elsewhere.test", ["Payroll manager"]);

    expect(
      await screen.findByText(
        "Enter an email on the Owner’s domain, novak.test",
      ),
    ).toBeInTheDocument();
    expect(emailField()).toHaveValue("pam@elsewhere.test");
    expect(await asAlice.listMembers(id)).toEqual([]);
  });

  it("asks for a role before sending anything", async () => {
    const id = await addAccount();
    renderAt(`/accounts/${id}/members`, managerOf(id));
    await screen.findByText("No Account members yet");

    addByForm("pam@novak.test", []);

    expect(
      await screen.findByText("Choose at least one role"),
    ).toBeInTheDocument();
    expect(await asAlice.listMembers(id)).toEqual([]);
  });

  it.each([
    ["its Owner", managerOf],
    ["an Account team member who covers it", accountTeamMemberOf],
  ])(
    "lets %s change a member's roles as each switch flips, and remove them once confirmed",
    async (_, grantsOn) => {
      const id = await addAccount();
      await asAlice.addMember(id, {
        email: "pam@novak.test",
        roles: ["payroll_manager"],
      });
      renderAt(`/accounts/${id}/members`, grantsOn(id));
      expect(
        screen.queryByRole("group", { name: "pam@novak.test’s roles" }),
      ).toBeNull();

      await openMenu("pam@novak.test", "Change roles");
      const roles = within(
        await screen.findByRole("group", { name: "pam@novak.test’s roles" }),
      );
      // Their only role can't be taken away: that's Remove.
      expect(
        roles.getByRole("switch", { name: "Payroll manager" }),
      ).toBeDisabled();

      fireEvent.click(roles.getByRole("switch", { name: "Workforce manager" }));
      expect(
        await screen.findByText("Saved pam@novak.test’s roles"),
      ).toBeInTheDocument();
      await waitFor(async () =>
        expect(await members()).toEqual([
          ["pam@novak.test", "Payroll manager", "Workforce manager"],
        ]),
      );
      expect(
        roles.getByRole("switch", { name: "Payroll manager" }),
      ).toBeEnabled();

      fireEvent.click(roles.getByRole("switch", { name: "Payroll manager" }));
      await waitFor(async () =>
        expect(await members()).toEqual([
          ["pam@novak.test", "Workforce manager"],
        ]),
      );
      expect(
        roles.getByRole("switch", { name: "Workforce manager" }),
      ).toBeDisabled();

      await openMenu("pam@novak.test", "Remove");
      const dialog = within(await screen.findByRole("dialog"));
      fireEvent.click(dialog.getByRole("button", { name: "Remove" }));

      expect(
        await screen.findByText("No Account members yet"),
      ).toBeInTheDocument();
      expect(await asAlice.listMembers(id)).toEqual([]);
    },
  );

  it("keeps the dialog open, saying why inside, when a removal fails", async () => {
    const id = await addAccount();
    await asAlice.addMember(id, {
      email: "pam@novak.test",
      roles: ["payroll_manager"],
    });
    renderAt(`/accounts/${id}/members`, undefined, networkFailure);

    await openMenu("pam@novak.test", "Remove");
    const dialog = within(
      await screen.findByRole("dialog", { name: "Remove pam@novak.test?" }),
    );
    fireEvent.click(dialog.getByRole("button", { name: "Remove" }));

    expect(await dialog.findByRole("alert")).toHaveTextContent(
      "Couldn’t remove pam@novak.test: something went wrong. Try again.",
    );
    expect(dialog.getByRole("button", { name: "Remove" })).toBeEnabled();
  });

  const coversAccount =
    "Someone in an Account team that covers this Account can only be given a role by its Owner or an Administrator";

  it("refuses an Account team member adding someone whose team covers it, on the email", async () => {
    const id = await addAccount();
    renderAt(`/accounts/${id}/members`, accountTeamMemberOf(id));
    await screen.findByText("No Account members yet");

    addByForm("Ann@novak.test", ["Workforce manager"]);

    expect(await screen.findByText(coversAccount)).toBeInTheDocument();
    expect(emailField()).toHaveValue("Ann@novak.test");
    expect(await asAlice.listMembers(id)).toEqual([]);
  });

  it("refuses them changing such a member's roles, beside the switches", async () => {
    const id = await addAccount();
    await asAlice.addMember(id, {
      email: colleague,
      roles: ["payroll_manager"],
    });
    renderAt(`/accounts/${id}/members`, accountTeamMemberOf(id));

    await openMenu(colleague, "Change roles");
    const workforce = within(
      await screen.findByRole("group", { name: `${colleague}’s roles` }),
    ).getByRole("switch", { name: "Workforce manager" });
    fireEvent.click(workforce);

    expect(await screen.findByRole("alert")).toHaveTextContent(coversAccount);
    expect(workforce).not.toBeChecked();
    expect(await members()).toEqual([[colleague, "Payroll manager"]]);
  });

  it("changes one member's roles at a time, and closes with the ×", async () => {
    const id = await addAccount();
    for (const email of ["pam@novak.test", "wes@novak.test"]) {
      await asAlice.addMember(id, { email, roles: ["payroll_manager"] });
    }
    renderAt(`/accounts/${id}/members`, managerOf(id));
    const rolesOf = (email: string) =>
      screen.queryByRole("group", { name: `${email}’s roles` });

    await openMenu("pam@novak.test", "Change roles");
    expect(rolesOf("pam@novak.test")).not.toBeNull();

    await openMenu("wes@novak.test", "Change roles");
    expect(rolesOf("wes@novak.test")).not.toBeNull();
    expect(rolesOf("pam@novak.test")).toBeNull();

    fireEvent.click(
      screen.getByRole("button", {
        name: "Stop changing wes@novak.test’s roles",
      }),
    );
    expect(rolesOf("wes@novak.test")).toBeNull();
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
    expect(
      screen.queryByRole("button", { name: "Actions for pam@novak.test" }),
    ).toBeNull();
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
    const context = requestContext();
    withFga(context, memberOf(id), { stale });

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
