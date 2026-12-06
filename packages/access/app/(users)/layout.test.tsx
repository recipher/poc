import { fireEvent, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { aUser, fakeApi } from "../../testing/api";
import { navigateTo, router } from "../../testing/next";
import { renderPage } from "../../testing/render";
import UsersLayout from "./layout";
import NoUserSelected from "./page";

vi.mock("next/navigation", () => import("../../testing/next"));
vi.mock("next/link", () => import("../../testing/next"));

const alice = aUser();
const bob = aUser({
  id: "auth0|bob",
  name: "Bob Baker",
  email: "bob@example.com",
  blocked: true,
});
const nameless = aUser({ id: "auth0|carol", name: "", email: "carol@x.com" });

/** Everyone, and enough more to fill a second page. */
const many = Array.from({ length: 25 }, (_, n) =>
  aUser({ id: `auth0|${n}`, name: `User ${n}`, email: `user${n}@test.com` }),
);

function renderAt(url: string) {
  navigateTo(url);
  renderPage(
    <UsersLayout>
      <NoUserSelected />
    </UsersLayout>,
  );
}

function list() {
  return within(screen.getByRole("region", { name: "Users" }));
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("the list of Users", () => {
  it("lists every User beside the prompt to pick one", async () => {
    fakeApi([alice, bob, nameless]);
    renderAt("/");

    expect(screen.getByRole("status")).toHaveTextContent("Loading Users…");
    const links = await list().findAllByRole("link");
    expect(links.map((link) => link.getAttribute("href"))).toEqual([
      "/users/auth0%7Calice",
      "/users/auth0%7Cbob",
      "/users/auth0%7Ccarol",
    ]);
    expect(screen.getByText("Select a User")).toBeInTheDocument();
  });

  it("shows a name and email, or the email alone, and who's blocked", async () => {
    fakeApi([alice, bob, nameless]);
    renderAt("/");

    const aliceLink = await list().findByRole("link", { name: /Alice/ });
    expect(aliceLink).toHaveTextContent("Alice Archeralice@example.com");
    expect(aliceLink).not.toHaveTextContent("Blocked");
    expect(list().getByRole("link", { name: /Bob/ })).toHaveTextContent(
      "Blocked",
    );
    expect(list().getByRole("link", { name: /carol/ })).toHaveTextContent(
      /^carol@x\.com$/,
    );
  });

  it("marks the User selected, and keeps the search in each link", async () => {
    fakeApi([alice, bob]);
    renderAt("/users/auth0%7Cbob?q=example");

    const bobLink = await screen.findByRole("link", { name: /Bob/ });
    expect(bobLink).toHaveAttribute("aria-current", "page");
    expect(bobLink).toHaveAttribute("href", "/users/auth0%7Cbob?q=example");
    expect(screen.getByRole("link", { name: /Alice/ })).not.toHaveAttribute(
      "aria-current",
    );
  });

  it("searches from the first page, replacing the history entry", async () => {
    fakeApi([alice, bob]);
    renderAt("/users/auth0%7Cbob?page=2");

    fireEvent.change(await screen.findByRole("searchbox"), {
      target: { value: " bob " },
    });

    await vi.waitFor(() =>
      expect(router.replace).toHaveBeenCalledWith("/users/auth0%7Cbob?q=bob", {
        scroll: false,
      }),
    );
  });

  it("shows only the Users a search finds", async () => {
    fakeApi([alice, bob]);
    renderAt("/?q=bob");

    expect(await list().findByRole("link", { name: /Bob/ })).toBeVisible();
    expect(list().queryByRole("link", { name: /Alice/ })).toBeNull();
  });

  it("says when a search finds nobody", async () => {
    fakeApi([alice]);
    renderAt("/?q=zed");

    expect(
      (await screen.findByText("zed", { selector: "strong" })).closest("p"),
    ).toHaveTextContent(/^No Users match zed\.$/);
  });

  it("says why it couldn't load the Users", async () => {
    fakeApi([alice]).refuse(502, "Auth0 is down");
    renderAt("/");

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Couldn’t load Users: Auth0 is down",
    );
  });
});

describe("the list's pages", () => {
  it("links to the next page, keeping the search, but not back from the first", async () => {
    fakeApi(many);
    renderAt("/?q=user");

    const pages = within(await screen.findByRole("navigation"));
    expect(pages.getByText("Page 1 of 2")).toBeVisible();
    expect(pages.getByRole("button", { name: "Previous page" })).toBeDisabled();
    expect(pages.getByRole("link", { name: "Next page" })).toHaveAttribute(
      "href",
      "/?q=user&page=2",
    );
  });

  it("links back from the last page, but not on", async () => {
    fakeApi(many);
    renderAt("/users/auth0%7C3?page=2");

    const pages = within(await screen.findByRole("navigation"));
    expect(await pages.findByText("Page 2 of 2")).toBeVisible();
    expect(pages.getByRole("link", { name: "Previous page" })).toHaveAttribute(
      "href",
      "/users/auth0%7C3",
    );
    expect(pages.getByRole("button", { name: "Next page" })).toBeDisabled();
  });
});

describe("inviting from the list", () => {
  it("opens the new User, keeping the search", async () => {
    fakeApi([alice]);
    renderAt("/?q=a");

    fireEvent.click(screen.getByRole("button", { name: "Invite a User" }));
    fireEvent.change(screen.getByLabelText("Email"), {
      target: { value: "dan@example.com" },
    });
    fireEvent.change(screen.getByLabelText("Name"), {
      target: { value: "Dan Day" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Invite" }));
    fireEvent.click(await screen.findByRole("button", { name: "Done" }));

    expect(router.push).toHaveBeenCalledWith("/users/auth0%7Cnew?q=a");
  });
});
