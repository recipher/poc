import { screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { aSignIn, aUser, fakeApi } from "../../../../testing/api";
import { navigateTo } from "../../../../testing/next";
import { renderPage } from "../../../../testing/render";
import SelectedUserLayout from "./layout";
import UserPage from "./page";

vi.mock("next/navigation", () => import("../../../../testing/next"));
vi.mock("next/link", () => import("../../../../testing/next"));

const alice = aUser();

/** The page at a User's own address, inside the layout Next gives it. */
function renderAt(url: string) {
  navigateTo(url);
  return renderPage(
    <SelectedUserLayout>
      <UserPage />
    </SelectedUserLayout>,
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("a User's own address", () => {
  it("shows their Sign-ins, the first tab", async () => {
    fakeApi([alice], {
      signIns: { "auth0|alice": [aSignIn({ app: "Worker" })] },
    });
    renderAt("/users/auth0%7Calice");

    const table = await screen.findByRole("table");
    expect(within(table).getByText("Worker")).toBeVisible();
    expect(screen.queryByText("Email verified", { selector: "dt" })).toBeNull();
  });

  it("pages their Sign-ins at the User's own address, keeping the list's search", async () => {
    const many = Array.from({ length: 25 }, () => aSignIn());
    fakeApi([alice], { signIns: { "auth0|alice": many } });
    renderAt("/users/auth0%7Calice?q=al");

    const pages = within(
      await screen.findByRole("navigation", { name: "Sign-ins pages" }),
    );
    expect(pages.getByRole("link", { name: "Next page" })).toHaveAttribute(
      "href",
      "/users/auth0%7Calice?q=al&sign-ins-page=2",
    );
  });
});
