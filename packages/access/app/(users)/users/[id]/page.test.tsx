import { fireEvent, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { usersQuery } from "../../../lib/queries";
import { selfBlockRefusal } from "../../../lib/users";
import { aUser, fakeApi } from "../../../../testing/api";
import { navigateTo } from "../../../../testing/next";
import { renderPage, testQueryClient } from "../../../../testing/render";
import SelectedUser from "./page";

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

function renderAt(url: string, options?: { signedInId?: string }) {
  navigateTo(url);
  return renderPage(<SelectedUser />, options);
}

/** The value beside `term` in the User's details. */
function detail(term: string) {
  return screen.getByText(term, { selector: "dt" }).nextElementSibling;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("a User's page", () => {
  it("shows everything Access knows of them", async () => {
    fakeApi([alice]);
    renderAt("/users/auth0%7Calice");

    expect(screen.getByRole("status")).toHaveTextContent("Loading the User…");
    expect(
      await screen.findByRole("heading", { name: "Alice Archer" }),
    ).toBeVisible();
    expect(detail("Name")).toHaveTextContent("Alice Archer");
    expect(detail("Email")).toHaveTextContent("alice@example.com");
    expect(detail("Email verified")).toHaveTextContent("Yes");
    expect(detail("Blocked")).toHaveTextContent("No");
    expect(detail("Created")).toHaveTextContent("2 Jan 2026");
    expect(detail("Last sign-in")).toHaveTextContent("1 Dec 2026");
    expect(detail("Sign-ins")).toHaveTextContent("3");
    expect(detail("User id")).toHaveTextContent("auth0|alice");
  });

  it("says what a User without a name or sign-in doesn't have", async () => {
    fakeApi([bob]);
    renderAt("/users/auth0%7Cbob");

    expect(
      await screen.findByRole("heading", { name: "bob@example.com" }),
    ).toBeVisible();
    expect(detail("Name")).toHaveTextContent("Not set");
    expect(detail("Email verified")).toHaveTextContent("No");
    expect(detail("Blocked")).toHaveTextContent("Yes");
    expect(detail("Last sign-in")).toHaveTextContent("Never");
  });

  it("shows them at once from the list while it fetches them afresh", async () => {
    const api = fakeApi([{ ...alice, name: "Alice Afresh" }]);
    navigateTo("/users/auth0%7Calice");
    const queryClient = testQueryClient();
    queryClient.setQueryData(usersQuery({ q: "", page: 1 }).queryKey, {
      users: [alice],
      page: 1,
      pages: 1,
    });
    renderPage(<SelectedUser />, { queryClient });

    expect(screen.getByRole("heading", { name: "Alice Archer" })).toBeVisible();
    expect(
      await screen.findByRole("heading", { name: "Alice Afresh" }),
    ).toBeVisible();
    expect(api.requests).toEqual([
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
  it("blocks them, saying when it takes effect", async () => {
    const api = fakeApi([alice]);
    renderAt("/users/auth0%7Calice");

    expect(
      await screen.findByText(/A block takes effect at their next sign-in/),
    ).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Block" }));

    expect(
      await screen.findByRole("button", { name: "Unblock" }),
    ).toBeEnabled();
    expect(detail("Blocked")).toHaveTextContent("Yes");
    expect(api.requests).toContainEqual({
      method: "PATCH",
      path: "/api/users/auth0%7Calice",
      body: { blocked: true },
    });
  });

  it("unblocks them", async () => {
    const api = fakeApi([bob]);
    renderAt("/users/auth0%7Cbob");

    fireEvent.click(await screen.findByRole("button", { name: "Unblock" }));

    expect(await screen.findByRole("button", { name: "Block" })).toBeEnabled();
    expect(api.requests).toContainEqual({
      method: "PATCH",
      path: "/api/users/auth0%7Cbob",
      body: { blocked: false },
    });
  });

  it("updates them in the list too", async () => {
    fakeApi([alice]);
    navigateTo("/users/auth0%7Calice");
    const queryClient = renderPage(<SelectedUser />);
    const listKey = usersQuery({ q: "", page: 1 }).queryKey;
    queryClient.setQueryData(listKey, { users: [alice], page: 1, pages: 1 });

    fireEvent.click(await screen.findByRole("button", { name: "Block" }));
    await screen.findByRole("button", { name: "Unblock" });

    expect(queryClient.getQueryData(listKey)).toMatchObject({
      users: [{ id: "auth0|alice", blocked: true }],
    });
  });

  it("won't let an Administrator block themselves", async () => {
    fakeApi([alice]);
    renderAt("/users/auth0%7Calice", { signedInId: "auth0|alice" });

    expect(await screen.findByRole("button", { name: "Block" })).toBeDisabled();
    expect(screen.getByText(selfBlockRefusal)).toBeVisible();
  });

  it("says why a block failed", async () => {
    const api = fakeApi([alice]);
    renderAt("/users/auth0%7Calice");

    const block = await screen.findByRole("button", { name: "Block" });
    api.refuse(409, "Not today");
    fireEvent.click(block);

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Couldn’t block this User: Not today",
    );
    expect(
      within(screen.getByRole("article")).getByRole("button", {
        name: "Block",
      }),
    ).toBeEnabled();
  });
});
