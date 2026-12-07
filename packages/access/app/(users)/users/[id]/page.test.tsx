import { screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { aUser, fakeApi } from "../../../../testing/api";
import { navigateTo } from "../../../../testing/next";
import { renderPage } from "../../../../testing/render";
import SelectedUserLayout from "./layout";
import UserDetailsPage from "./page";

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

/** A User's Details at `url`, inside the layout Next gives them. */
function renderAt(url: string) {
  navigateTo(url);
  return renderPage(
    <SelectedUserLayout>
      <UserDetailsPage />
    </SelectedUserLayout>,
  );
}

/** The value beside `term` in the User's details. */
function detail(term: string) {
  return screen.getByText(term, { selector: "dt" }).nextElementSibling;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("a User's Details", () => {
  it("shows everything Access knows of them", async () => {
    fakeApi([alice]);
    renderAt("/users/auth0%7Calice");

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

  it("fetches the User once, for the header and the Details both", async () => {
    const api = fakeApi([alice]);
    renderAt("/users/auth0%7Calice");

    await screen.findByText("Alice Archer", { selector: "dd" });
    expect(api.requests).toEqual([
      { method: "GET", path: "/api/users/auth0%7Calice", body: undefined },
    ]);
  });
});
