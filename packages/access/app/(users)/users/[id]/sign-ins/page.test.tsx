import {
  cleanup,
  fireEvent,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { SignIn } from "../../../../lib/sign-ins";
import { aSignIn, aUser, fakeApi } from "../../../../../testing/api";
import { navigateTo } from "../../../../../testing/next";
import { renderPage } from "../../../../../testing/render";
import SelectedUserLayout from "../layout";
import UserSignInsPage from "./page";

vi.mock("next/navigation", () => import("../../../../../testing/next"));
vi.mock("next/link", () => import("../../../../../testing/next"));

const alice = aUser();
const bob = aUser({
  id: "auth0|bob",
  name: "",
  email: "bob@example.com",
  blocked: true,
});

const signInsPath = "/api/users/auth0%7Calice/sign-ins";

/** A User's Sign-ins at `url`, inside the layout Next gives them. */
function renderAt(url: string) {
  navigateTo(url);
  return renderPage(
    <SelectedUserLayout>
      <UserSignInsPage />
    </SelectedUserLayout>,
  );
}

/** The Sign-ins table's rows, each as its cells' text, once it shows. */
async function rows() {
  const table = await screen.findByRole("table");
  return within(table)
    .getAllByRole<HTMLTableRowElement>("row")
    .map((row) => [...row.cells].map((cell) => cell.textContent));
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("a User's Sign-ins", () => {
  it("lists when, whether it succeeded, the App, where from and the browser, newest first as given", async () => {
    const signIns: SignIn[] = [
      aSignIn({
        at: "2026-12-03T09:15:00.000Z",
        app: "Worker",
        ip: "203.0.113.7",
        place: "Leeds, United Kingdom",
        browser: "Chrome 131.0.0 / Mac OS 10.15.7",
      }),
      aSignIn({
        at: "2026-12-02T18:40:00.000Z",
        succeeded: false,
        reason: "Wrong email or password.",
        app: "All Applications",
        ip: "198.51.100.4",
        place: "France",
        browser: "Firefox 133.0.0 / Windows 10.0.0",
      }),
    ];
    fakeApi([alice], { signIns: { "auth0|alice": signIns } });
    renderAt("/users/auth0%7Calice/sign-ins");

    expect(await rows()).toEqual([
      ["When", "Outcome", "App", "Where from", "Browser"],
      [
        "3 Dec 2026, 09:15",
        "Succeeded",
        "Worker",
        "203.0.113.7Leeds, United Kingdom",
        "Chrome 131.0.0 / Mac OS 10.15.7",
      ],
      [
        "2 Dec 2026, 18:40",
        "FailedWrong email or password.",
        "All Applications",
        "198.51.100.4France",
        "Firefox 133.0.0 / Windows 10.0.0",
      ],
    ]);
  });

  it("shows where from as whichever of the IP address and place Auth0 knows", async () => {
    fakeApi([alice], {
      signIns: {
        "auth0|alice": [
          aSignIn({ ip: "203.0.113.7", place: null }),
          aSignIn({ ip: null, place: "Leeds, United Kingdom" }),
        ],
      },
    });
    renderAt("/users/auth0%7Calice/sign-ins");

    expect((await rows()).slice(1).map((row) => row[3])).toEqual([
      "203.0.113.7",
      "Leeds, United Kingdom",
    ]);
  });

  it("leaves where from and the browser empty when Auth0 knows neither", async () => {
    fakeApi([alice], {
      signIns: {
        "auth0|alice": [aSignIn({ ip: null, place: null, browser: null })],
      },
    });
    renderAt("/users/auth0%7Calice/sign-ins");

    expect((await rows())[1]?.slice(2)).toEqual(["Shell", "", ""]);
  });

  it("marks a failure with a red Failed badge beside Auth0's reason", async () => {
    fakeApi([alice], {
      signIns: {
        "auth0|alice": [
          aSignIn({ succeeded: false, reason: "user is blocked" }),
        ],
      },
    });
    renderAt("/users/auth0%7Calice/sign-ins");

    const failed = await screen.findByText("Failed");
    expect(failed).toHaveAttribute("data-variant", "destructive");
    expect(failed.closest("td")).toHaveTextContent("Faileduser is blocked");
  });

  it("says Auth0 keeps sign-ins for 30 days, under the table", async () => {
    fakeApi([alice], { signIns: { "auth0|alice": [aSignIn()] } });
    renderAt("/users/auth0%7Calice/sign-ins");

    await screen.findByRole("table");
    expect(screen.getByText("Auth0 keeps sign-ins for 30 days")).toBeVisible();
  });

  it("says when there are none, and that Auth0 keeps sign-ins for 30 days", async () => {
    fakeApi([alice]);
    renderAt("/users/auth0%7Calice/sign-ins");

    expect(
      await screen.findByText("No sign-ins in the time Auth0 keeps them"),
    ).toBeVisible();
    expect(screen.queryByRole("table")).toBeNull();
    expect(screen.getByText("Auth0 keeps sign-ins for 30 days")).toBeVisible();
  });

  it("says it's loading them", async () => {
    const api = fakeApi([alice], { signIns: { "auth0|alice": [aSignIn()] } });
    const release = api.hold(signInsPath);
    renderAt("/users/auth0%7Calice/sign-ins");

    expect(await screen.findByText("Loading sign-ins…")).toHaveAttribute(
      "role",
      "status",
    );
    release();
    await screen.findByRole("table");
    expect(screen.queryByText("Loading sign-ins…")).toBeNull();
  });

  it("says why it couldn't load them", async () => {
    fakeApi([alice]).refuse(502, "Insufficient scope", signInsPath);
    renderAt("/users/auth0%7Calice/sign-ins");

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Couldn’t load sign-ins: Insufficient scope",
    );
    expect(screen.getByRole("heading", { name: "Alice Archer" })).toBeVisible();
  });

  it("fetches them afresh each time the tab opens", async () => {
    const api = fakeApi([alice]);
    const asked = () =>
      api.requests.filter(({ path }) => path === signInsPath).length;
    const queryClient = renderAt("/users/auth0%7Calice/sign-ins");
    await screen.findByText("No sign-ins in the time Auth0 keeps them");
    expect(asked()).toBe(1);
    cleanup();

    renderPage(
      <SelectedUserLayout>
        <UserSignInsPage />
      </SelectedUserLayout>,
      { queryClient },
    );

    await waitFor(() => expect(asked()).toBe(2));
  });

  it("says there's no such User", async () => {
    fakeApi([alice]);
    renderAt("/users/auth0%7Cnobody/sign-ins");

    expect(
      await screen.findByRole("heading", { name: "No such User" }),
    ).toBeVisible();
    expect(screen.queryByRole("table")).toBeNull();
  });

  it("marks the Sign-ins tab current, keeping the list's search", async () => {
    fakeApi([alice]);
    renderAt("/users/auth0%7Calice/sign-ins?q=al");

    await screen.findByRole("heading", { name: "Alice Archer" });
    const tabs = within(screen.getByRole("navigation", { name: "User" }));
    expect(tabs.getByRole("link", { name: "Sign-ins" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(tabs.getByRole("link", { name: "Sign-ins" })).toHaveAttribute(
      "href",
      "/users/auth0%7Calice/sign-ins?q=al",
    );
  });
});

describe("paging a User's Sign-ins", () => {
  /** 25 Sign-ins, newest first, a minute apart: 1 Dec, 00:25 to 00:01. */
  const many = Array.from({ length: 25 }, (_, index) =>
    aSignIn({
      at: new Date(Date.UTC(2026, 11, 1, 0, 25 - index)).toISOString(),
    }),
  );

  /** The Sign-ins' Pager, once it shows. */
  async function pager() {
    return within(
      await screen.findByRole("navigation", { name: "Sign-ins pages" }),
    );
  }

  it("shows the first ten, with a Pager to the next", async () => {
    fakeApi([alice], { signIns: { "auth0|alice": many } });
    renderAt("/users/auth0%7Calice/sign-ins");

    const pages = await pager();
    expect(pages.getByText("Page 1 of 3")).toBeVisible();
    expect(pages.getByRole("button", { name: "Previous page" })).toBeDisabled();
    expect(pages.getByRole("link", { name: "Next page" })).toHaveAttribute(
      "href",
      "/users/auth0%7Calice/sign-ins?sign-ins-page=2",
    );
    const shown = await rows();
    expect(shown).toHaveLength(11);
    expect(shown[1][0]).toBe("1 Dec 2026, 00:25");
  });

  it("shows the page sign-ins-page names", async () => {
    const api = fakeApi([alice], { signIns: { "auth0|alice": many } });
    renderAt("/users/auth0%7Calice/sign-ins?sign-ins-page=2");

    const pages = await pager();
    expect(pages.getByText("Page 2 of 3")).toBeVisible();
    expect(pages.getByRole("link", { name: "Previous page" })).toHaveAttribute(
      "href",
      "/users/auth0%7Calice/sign-ins",
    );
    expect((await rows())[1][0]).toBe("1 Dec 2026, 00:15");
    expect(api.requests.map(({ path }) => path)).toContain(
      `${signInsPath}?page=2`,
    );
  });

  it("shows the last page for one past the end", async () => {
    fakeApi([alice], { signIns: { "auth0|alice": many } });
    renderAt("/users/auth0%7Calice/sign-ins?sign-ins-page=9");

    const pages = await pager();
    expect(pages.getByText("Page 3 of 3")).toBeVisible();
    expect(pages.getByRole("button", { name: "Next page" })).toBeDisabled();
    expect(await rows()).toHaveLength(6);
  });

  it("keeps the list's search, and leaves the list's own page alone", async () => {
    const api = fakeApi([alice], { signIns: { "auth0|alice": many } });
    renderAt(
      "/users/auth0%7Calice/sign-ins?q=al&page=2&size=5&sign-ins-page=2",
    );

    const pages = await pager();
    expect(pages.getByRole("link", { name: "Next page" })).toHaveAttribute(
      "href",
      "/users/auth0%7Calice/sign-ins?q=al&page=2&size=5&sign-ins-page=3",
    );
    expect(pages.getByRole("link", { name: "Previous page" })).toHaveAttribute(
      "href",
      "/users/auth0%7Calice/sign-ins?q=al&page=2&size=5",
    );
    expect(api.requests.map(({ path }) => path)).toContain(
      `${signInsPath}?page=2`,
    );
    const tabs = within(screen.getByRole("navigation", { name: "User" }));
    expect(tabs.getByRole("link", { name: "Sign-ins" })).toHaveAttribute(
      "href",
      "/users/auth0%7Calice/sign-ins?q=al&page=2&size=5",
    );
  });
});

describe("blocking from the Sign-ins tab", () => {
  it("blocks the User from the header, once confirmed", async () => {
    fakeApi([alice]);
    renderAt("/users/auth0%7Calice/sign-ins");

    fireEvent.click(await screen.findByRole("button", { name: "Block" }));
    const dialog = within(
      screen.getByRole("dialog", { name: "Block Alice Archer?" }),
    );
    fireEvent.click(dialog.getByRole("button", { name: "Block" }));

    expect(
      await screen.findByRole("button", { name: "Unblock" }),
    ).toBeEnabled();
    expect(await screen.findByRole("status")).toHaveTextContent(
      "Blocked Alice Archer",
    );
    expect(screen.getByRole("navigation", { name: "User" })).toBeVisible();
  });

  it("unblocks the User from the header", async () => {
    fakeApi([bob]);
    renderAt("/users/auth0%7Cbob/sign-ins");

    fireEvent.click(await screen.findByRole("button", { name: "Unblock" }));

    expect(await screen.findByRole("button", { name: "Block" })).toBeEnabled();
    expect(await screen.findByRole("status")).toHaveTextContent(
      "Unblocked bob@example.com",
    );
  });
});
