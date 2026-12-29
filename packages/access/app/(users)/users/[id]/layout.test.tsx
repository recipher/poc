import {
  cleanup,
  fireEvent,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { usersQuery } from "../../../lib/queries";
import { pageSize, selfBlockRefusal } from "../../../lib/users";
import { aUser, fakeApi, somePermissions } from "../../../../testing/api";
import { navigateTo } from "../../../../testing/next";
import { renderPage, testQueryClient } from "../../../../testing/render";
import SelectedUserLayout from "./layout";
import UserPage from "./page";

vi.mock("next/navigation", () => import("../../../../testing/next"));
vi.mock("next/link", () => import("../../../../testing/next"));

const alice = aUser();
const bob = aUser({
  id: "auth0|bob",
  name: "",
  email: "bob@example.com",
  emailVerified: false,
  blocked: true,
  lastSignIn: null,
  signInCount: 0,
});

/** A User's page as Next gives it: the layout around its first tab. */
const page = (
  <SelectedUserLayout>
    <UserPage />
  </SelectedUserLayout>
);

function renderAt(url: string, options?: { signedInId?: string }) {
  navigateTo(url);
  return renderPage(page, options);
}

/**
 * The page's header, found even while a dialog hides the page behind it
 * from assistive technology.
 */
function banner() {
  return within(screen.getByRole("banner", { hidden: true }));
}

/** The value beside `term` in the User's details, in their header. */
function detail(term: string) {
  return banner().getByText(term, { selector: "dt" }).nextElementSibling;
}

/** The Blocked badge in the User's header, if they're blocked. */
function blockedBadge() {
  return banner().queryByText("Blocked");
}

/** The page's header, once it shows the User called `name`. */
async function header(name: string) {
  const heading = await screen.findByRole("heading", { name });
  return within(heading.closest("header")!);
}

/** The labels of the buttons in `dialog`, in order. */
function buttonLabels(dialog: Pick<typeof screen, "getAllByRole">) {
  return dialog.getAllByRole("button").map((button) => button.textContent);
}

/** Opens the Block dialog and confirms it, giving the dialog. */
async function confirmBlock() {
  fireEvent.click(await screen.findByRole("button", { name: "Block" }));
  const dialog = within(screen.getByRole("dialog"));
  fireEvent.click(dialog.getByRole("button", { name: "Block" }));
  return dialog;
}

describe("a User's page", () => {
  it("says it's loading the User", async () => {
    fakeApi([alice]);
    renderAt("/users/auth0%7Calice");

    expect(screen.getByRole("status")).toHaveTextContent("Loading the User…");
    expect(
      await screen.findByRole("heading", { name: "Alice Archer" }),
    ).toBeVisible();
  });

  it("heads the page with their name, a Blocked badge and their action", async () => {
    fakeApi([bob]);
    renderAt("/users/auth0%7Cbob");

    const bobs = await header("bob@example.com");
    expect(bobs.getByText("Blocked")).toBeVisible();
    expect(bobs.getByRole("button", { name: "Unblock" })).toBeEnabled();
  });

  it("shows no Blocked badge for a User who isn't blocked", async () => {
    fakeApi([alice]);
    renderAt("/users/auth0%7Calice");

    const alices = await header("Alice Archer");
    expect(alices.queryByText("Blocked")).toBeNull();
    expect(alices.getByRole("button", { name: "Block" })).toBeEnabled();
  });

  it("shows them at once from the list while it fetches them afresh", async () => {
    const api = fakeApi([{ ...alice, name: "Alice Afresh" }]);
    navigateTo("/users/auth0%7Calice");
    const queryClient = testQueryClient();
    queryClient.setQueryData(
      usersQuery({ q: "", page: 1, size: pageSize }).queryKey,
      {
        users: [alice],
        page: 1,
        pages: 1,
      },
    );
    renderPage(page, { queryClient });

    expect(screen.getByRole("heading", { name: "Alice Archer" })).toBeVisible();
    expect(
      await screen.findByRole("heading", { name: "Alice Afresh" }),
    ).toBeVisible();
    expect(
      api.requests.filter(({ path }) => path === "/api/users/auth0%7Calice"),
    ).toEqual([
      { method: "GET", path: "/api/users/auth0%7Calice", body: undefined },
    ]);
  });

  it("links back to the list, keeping its search", async () => {
    fakeApi([alice]);
    renderAt("/users/auth0%7Calice?q=al&page=2");

    expect(screen.getByRole("link", { name: "All Users" })).toHaveAttribute(
      "href",
      "/?q=al&page=2",
    );
  });

  it("shows their details in the header, beside the Blocked badge", async () => {
    fakeApi([alice]);
    renderAt("/users/auth0%7Calice");

    const alices = await header("Alice Archer");
    expect(alices.getByText("alice@example.com")).toBeVisible();
    expect(alices.getByText("Email verified")).toBeVisible();
    expect(alices.getAllByRole("term").map((term) => term.textContent)).toEqual(
      ["Name", "Created", "Last sign-in", "Sign-ins", "User id"],
    );
    expect(detail("Name")).toHaveTextContent("Alice Archer");
    expect(detail("Created")).toHaveTextContent("2 Jan 2026");
    expect(detail("Last sign-in")).toHaveTextContent("1 Dec 2026");
    expect(detail("Sign-ins")).toHaveTextContent("3");
    expect(detail("User id")).toHaveTextContent("auth0|alice");
  });

  it("says what a User without a name, a verified email or a sign-in doesn't have", async () => {
    fakeApi([bob]);
    renderAt("/users/auth0%7Cbob");

    const bobs = await header("bob@example.com");
    expect(bobs.getByText("Blocked")).toBeVisible();
    expect(bobs.getByText("Email not verified")).toBeVisible();
    expect(detail("Name")).toHaveTextContent("Not set");
    expect(detail("Last sign-in")).toHaveTextContent("Never");
    expect(detail("Sign-ins")).toHaveTextContent("0");
  });

  it("fetches the User once, for the header and the tab both", async () => {
    const api = fakeApi([alice]);
    renderAt("/users/auth0%7Calice");

    await header("Alice Archer");
    await screen.findByRole("switch", { name: "Administrator" });
    expect(
      api.requests.filter(({ path }) => path === "/api/users/auth0%7Calice"),
    ).toHaveLength(1);
  });

  it("has no Details tab: its first tab, Permissions, is the User's own address, then Sign-ins, keeping the list's search", async () => {
    fakeApi([alice]);
    renderAt("/users/auth0%7Calice?q=al&page=2");

    await screen.findByRole("heading", { name: "Alice Archer" });
    const tabs = within(screen.getByRole("navigation", { name: "User" }));
    expect(tabs.getAllByRole("link").map((link) => link.textContent)).toEqual([
      "Permissions",
      "Sign-ins",
    ]);
    expect(tabs.getByRole("link", { name: "Permissions" })).toHaveAttribute(
      "href",
      "/users/auth0%7Calice?q=al&page=2",
    );
    expect(tabs.getByRole("link", { name: "Sign-ins" })).toHaveAttribute(
      "href",
      "/users/auth0%7Calice/sign-ins?q=al&page=2",
    );
    expect(tabs.getByRole("link", { name: "Permissions" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(
      await screen.findByRole("switch", { name: "Administrator" }),
    ).toBeVisible();
  });

  it("marks Sign-ins current at its address", async () => {
    fakeApi([alice]);
    navigateTo("/users/auth0%7Calice/sign-ins");
    renderPage(
      <SelectedUserLayout>
        <p>Sign-ins</p>
      </SelectedUserLayout>,
    );

    await screen.findByRole("heading", { name: "Alice Archer" });
    const tabs = within(screen.getByRole("navigation", { name: "User" }));
    expect(tabs.getByRole("link", { name: "Sign-ins" })).toHaveAttribute(
      "aria-current",
      "page",
    );
  });

  it("says there's no such User", async () => {
    fakeApi([alice]);
    renderAt("/users/auth0%7Cnobody");

    expect(
      await screen.findByRole("heading", { name: "No such User" }),
    ).toBeVisible();
    expect(
      screen.getByText("There’s no User with the id auth0|nobody."),
    ).toBeVisible();
  });

  it("says why it couldn't load them", async () => {
    fakeApi([alice]).refuse(502, "Auth0 is down");
    renderAt("/users/auth0%7Calice");

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Couldn’t load this User: Auth0 is down",
    );
  });
});

describe("blocking a User", () => {
  it("asks to confirm, saying when a block takes effect", async () => {
    const api = fakeApi([alice]);
    renderAt("/users/auth0%7Calice");

    fireEvent.click(await screen.findByRole("button", { name: "Block" }));

    const dialog = within(
      screen.getByRole("dialog", { name: "Block Alice Archer?" }),
    );
    expect(
      dialog.getByText(
        "A block takes effect at their next sign-in, within an hour. Their current Session continues until then.",
      ),
    ).toBeVisible();
    expect(buttonLabels(dialog)).toEqual(["Cancel", "Block"]);

    fireEvent.click(dialog.getByRole("button", { name: "Cancel" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(api.requests.map((r) => r.method)).not.toContain("PATCH");
    expect(blockedBadge()).toBeNull();
  });

  it("lists the Operations teams they're still in, saying a block doesn't remove them", async () => {
    fakeApi([alice], {
      permissions: {
        [alice.id]: somePermissions({ operationsTeams: ["t1", "t2"] }),
      },
    });
    renderAt("/users/auth0%7Calice");

    fireEvent.click(await screen.findByRole("button", { name: "Block" }));

    const dialog = within(screen.getByRole("dialog"));
    expect(
      await dialog.findByText(/still in 2 Operations teams/),
    ).toHaveTextContent("Blocking doesn’t remove them");
    expect(
      dialog.getByRole("link", { name: "Operations team 2" }),
    ).toHaveAttribute("href", "https://shell.test/entities/teams/t2/members");
  });

  it("says nothing of Operations teams to someone in none", async () => {
    fakeApi([alice]);
    renderAt("/users/auth0%7Calice");

    fireEvent.click(await screen.findByRole("button", { name: "Block" }));

    const dialog = within(screen.getByRole("dialog"));
    await waitFor(() =>
      expect(dialog.queryByText(/Operations team/)).toBeNull(),
    );
  });

  it("says when it couldn't tell which Operations teams they're in, still offering to block", async () => {
    const api = fakeApi([alice]);
    api.refuse(
      409,
      "This User has no email",
      "/api/users/auth0%7Calice/permissions",
    );
    renderAt("/users/auth0%7Calice");

    fireEvent.click(await screen.findByRole("button", { name: "Block" }));

    const dialog = within(screen.getByRole("dialog"));
    expect(
      await dialog.findByText(/Couldn’t check which Operations teams/),
    ).toBeVisible();
    expect(dialog.getByRole("button", { name: "Block" })).toBeEnabled();
  });

  it("no longer says when a block takes effect outside the confirmation", async () => {
    fakeApi([alice]);
    renderAt("/users/auth0%7Calice");

    await screen.findByRole("button", { name: "Block" });
    expect(screen.queryByText(/A block takes effect/)).toBeNull();
  });

  it("blocks them once confirmed, saying so while it does", async () => {
    const api = fakeApi([alice]);
    renderAt("/users/auth0%7Calice");

    await screen.findByRole("button", { name: "Block" });
    const release = api.hold();
    const dialog = await confirmBlock();

    expect(
      await dialog.findByRole("button", { name: "Blocking…" }),
    ).toBeDisabled();
    expect(screen.getByRole("dialog")).toBeVisible();
    release();

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(await screen.findByRole("status")).toHaveTextContent(
      "Blocked Alice Archer",
    );
    expect(screen.getByRole("button", { name: "Unblock" })).toBeEnabled();
    expect(blockedBadge()).toBeVisible();
    expect(api.requests).toContainEqual({
      method: "PATCH",
      path: "/api/users/auth0%7Calice",
      body: { blocked: true },
    });
  });

  it("updates them in the list too", async () => {
    fakeApi([alice]);
    navigateTo("/users/auth0%7Calice");
    const queryClient = renderPage(page);
    const listKey = usersQuery({ q: "", page: 1, size: pageSize }).queryKey;
    queryClient.setQueryData(listKey, { users: [alice], page: 1, pages: 1 });

    await confirmBlock();
    await screen.findByRole("button", { name: "Unblock" });

    expect(queryClient.getQueryData(listKey)).toMatchObject({
      users: [{ id: "auth0|alice", blocked: true }],
    });
  });

  it("says why a block failed in a toast, keeping the confirmation open", async () => {
    const api = fakeApi([alice]);
    renderAt("/users/auth0%7Calice");

    await screen.findByRole("button", { name: "Block" });
    api.refuse(409, "Not today");
    const dialog = await confirmBlock();

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Couldn't block Alice Archer: Not today",
    );
    expect(dialog.queryByRole("alert")).toBeNull();
    expect(screen.getByRole("dialog")).toBeVisible();
    expect(dialog.getByRole("button", { name: "Block" })).toBeEnabled();
    expect(blockedBadge()).toBeNull();
  });

  it("stays open while it blocks them, so an error isn't lost", async () => {
    const api = fakeApi([alice]);
    renderAt("/users/auth0%7Calice");

    await screen.findByRole("button", { name: "Block" });
    const release = api.hold();
    const dialog = await confirmBlock();
    await dialog.findByRole("button", { name: "Blocking…" });

    expect(dialog.getByRole("button", { name: "Cancel" })).toBeDisabled();
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    fireEvent.pointerDown(document.body);
    expect(screen.getByRole("dialog")).toBeVisible();

    api.refuse(502, "Auth0 is down");
    release();

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Couldn't block Alice Archer: Auth0 is down",
    );
    expect(screen.getByRole("dialog")).toBeVisible();
    expect(dialog.getByRole("button", { name: "Cancel" })).toBeEnabled();
  });

  it("tells an Administrator they can't block themselves", async () => {
    const api = fakeApi([alice]);
    renderAt("/users/auth0%7Calice", { signedInId: "auth0|alice" });

    fireEvent.click(await screen.findByRole("button", { name: "Block" }));

    expect(
      screen.queryByRole("dialog", { name: "Block Alice Archer?" }),
    ).toBeNull();
    const dialog = within(
      screen.getByRole("dialog", { name: "Can’t block Alice Archer" }),
    );
    expect(dialog.getByText(selfBlockRefusal)).toBeVisible();
    expect(buttonLabels(dialog)).toEqual(["Close"]);

    fireEvent.click(dialog.getByRole("button", { name: "Close" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(api.requests.map((r) => r.method)).not.toContain("PATCH");
  });
});

describe("a Blocked User's Connections", () => {
  const remainingNotice = "Their Connections haven’t been ended";
  const checkErrorNotice = "Couldn’t check their Connections";

  /** Blocks alice, whose Connections can't be ended, giving the API. */
  async function blockedWithConnectionsLeft() {
    const api = fakeApi([alice], { connectionsLeft: true });
    renderAt("/users/auth0%7Calice");
    await confirmBlock();
    await screen.findByText(remainingNotice);
    return api;
  }

  it("does not check Connections for a User who isn't blocked", async () => {
    const api = fakeApi([alice]);
    renderAt("/users/auth0%7Calice");

    await header("Alice Archer");
    expect(
      api.requests.filter(({ path }) => path.endsWith("/connections")),
    ).toEqual([]);
    expect(screen.queryByRole("note")).toBeNull();
  });

  it("renders nothing while checking a Blocked User's Connections and when none remain", async () => {
    const api = fakeApi([bob]);
    const release = api.hold("/api/users/auth0%7Cbob/connections");
    renderAt("/users/auth0%7Cbob");

    await header("bob@example.com");
    expect(screen.queryByRole("note")).toBeNull();
    release();

    await waitFor(() =>
      expect(api.requests).toContainEqual({
        method: "GET",
        path: "/api/users/auth0%7Cbob/connections",
        body: undefined,
      }),
    );
    expect(screen.queryByRole("note")).toBeNull();
  });

  it("checks Auth0 on load and shows the notice when a Blocked User still has Connections", async () => {
    const api = fakeApi([bob], { connectionsLeft: true });
    renderAt("/users/auth0%7Cbob");

    const note = (await screen.findByText(remainingNotice)).closest(
      "[role=note]",
    );
    expect(note).toHaveTextContent(
      "If you unblock them before ending their Connections, External agents they connected may be able to read as them again.",
    );
    expect(
      screen.getByRole("button", { name: "End Connections" }),
    ).toBeEnabled();
    expect(api.requests).toContainEqual({
      method: "GET",
      path: "/api/users/auth0%7Cbob/connections",
      body: undefined,
    });
  });

  it("stands when a block can't end them, seeds the cache without a redundant GET, and remembers after a reload", async () => {
    const api = await blockedWithConnectionsLeft();

    expect(blockedBadge()).toBeVisible();
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Blocked Alice Archer, but couldn’t end their Connections",
    );
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(
      screen.getByText(remainingNotice).closest("[role=note]"),
    ).toHaveTextContent(
      "If you unblock them before ending their Connections, External agents they connected may be able to read as them again.",
    );
    expect(
      screen.getByRole("button", { name: "End Connections" }),
    ).toBeEnabled();
    expect(
      api.requests.filter(
        ({ method, path }) =>
          method === "GET" && path === "/api/users/auth0%7Calice/connections",
      ),
    ).toEqual([]);

    // Reload: fresh DOM and QueryClient against the same API still finds remaining Connections.
    cleanup();
    renderAt("/users/auth0%7Calice");
    expect(await screen.findByText(remainingNotice)).toBeVisible();
    expect(api.requests).toContainEqual({
      method: "GET",
      path: "/api/users/auth0%7Calice/connections",
      body: undefined,
    });
  });

  it("seeds the cache without a redundant GET when a block ends them cleanly", async () => {
    const api = fakeApi([alice]);
    renderAt("/users/auth0%7Calice");

    await confirmBlock();
    await screen.findByRole("button", { name: "Unblock" });

    expect(screen.queryByRole("note")).toBeNull();
    expect(
      api.requests.filter(
        ({ method, path }) =>
          method === "GET" && path === "/api/users/auth0%7Calice/connections",
      ),
    ).toEqual([]);
  });

  it("no longer says so once End Connections succeeds", async () => {
    const api = await blockedWithConnectionsLeft();

    fireEvent.click(screen.getByRole("button", { name: "End Connections" }));

    expect(await screen.findByRole("status")).toHaveTextContent(
      "Ended Alice Archer’s Connections",
    );
    expect(screen.queryByText(remainingNotice)).toBeNull();
    expect(blockedBadge()).toBeVisible();
    expect(api.requests).toContainEqual({
      method: "DELETE",
      path: "/api/users/auth0%7Calice/connections",
      body: undefined,
    });
  });

  it("says why End Connections failed, and still offers to", async () => {
    const api = await blockedWithConnectionsLeft();
    api.refuse(502, "Auth0 didn’t end them");

    fireEvent.click(screen.getByRole("button", { name: "End Connections" }));

    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent(
        "Couldn’t end Alice Archer’s Connections: Auth0 didn’t end them",
      ),
    );
    expect(screen.getByText(remainingNotice)).toBeVisible();
    expect(
      screen.getByRole("button", { name: "End Connections" }),
    ).toBeEnabled();
  });

  it("says when it couldn't check their Connections, and retries on Try again", async () => {
    const api = fakeApi([bob], { connectionsLeft: true });
    api.refuse(
      502,
      "Auth0 didn’t answer",
      "/api/users/auth0%7Cbob/connections",
    );
    renderAt("/users/auth0%7Cbob");

    const note = (await screen.findByText(checkErrorNotice)).closest(
      "[role=note]",
    );
    expect(note).toHaveTextContent(
      "If you unblock them, External agents they connected may still be able to read as them.",
    );
    const tryAgain = screen.getByRole("button", { name: "Try again" });
    expect(tryAgain).toBeEnabled();

    // Clear the refusal by replacing the API with a working one and holding to verify disabled state.
    const working = fakeApi([bob], { connectionsLeft: true });
    const release = working.hold("/api/users/auth0%7Cbob/connections");
    fireEvent.click(tryAgain);

    await waitFor(() => expect(tryAgain).toBeDisabled());
    release();

    expect(await screen.findByText(remainingNotice)).toBeVisible();
    expect(screen.queryByText(checkErrorNotice)).toBeNull();
  });

  it("hides the notice on unblock without asking, and stays clear when blocked again cleanly", async () => {
    await blockedWithConnectionsLeft();

    fireEvent.click(screen.getByRole("button", { name: "Unblock" }));
    await screen.findByRole("button", { name: "Block" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByText(remainingNotice)).toBeNull();

    fakeApi([alice]);
    await confirmBlock();
    await screen.findByRole("button", { name: "Unblock" });

    expect(screen.queryByText(remainingNotice)).toBeNull();
  });
});

describe("unblocking a User", () => {
  it("unblocks them without asking", async () => {
    const api = fakeApi([bob]);
    renderAt("/users/auth0%7Cbob");

    fireEvent.click(await screen.findByRole("button", { name: "Unblock" }));

    expect(await screen.findByRole("button", { name: "Block" })).toBeEnabled();
    expect(await screen.findByRole("status")).toHaveTextContent(
      "Unblocked bob@example.com",
    );
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(blockedBadge()).toBeNull();
    expect(api.requests).toContainEqual({
      method: "PATCH",
      path: "/api/users/auth0%7Cbob",
      body: { blocked: false },
    });
  });

  it("says why an unblock failed, in a toast", async () => {
    const api = fakeApi([bob]);
    renderAt("/users/auth0%7Cbob");

    const unblock = await screen.findByRole("button", { name: "Unblock" });
    api.refuse(502, "Auth0 is down");
    fireEvent.click(unblock);

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Couldn't unblock bob@example.com: Auth0 is down",
    );
    expect(within(screen.getByRole("banner")).queryByRole("alert")).toBeNull();
    expect(screen.getByRole("button", { name: "Unblock" })).toBeEnabled();
    expect(blockedBadge()).toBeVisible();
  });
});
