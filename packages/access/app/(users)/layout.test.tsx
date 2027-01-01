import { fireEvent, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { aUser, fakeApi } from "../../testing/api";
import { navigateTo, router } from "../../testing/next";
import { renderPage, toast } from "../../testing/render";
import UsersLayout from "./layout";
import NoUserChosen from "./page";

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

const many = Array.from({ length: 25 }, (_, n) =>
  aUser({ id: `auth0|${n}`, name: `User ${n}`, email: `user${n}@test.com` }),
);

function renderAt(url: string) {
  navigateTo(url);
  renderPage(
    <UsersLayout>
      <NoUserChosen />
    </UsersLayout>,
  );
}

function list() {
  return within(screen.getByRole("region", { name: "Users" }));
}

describe("the list of Users", () => {
  it("lists every User beside the prompt to choose one", async () => {
    fakeApi([alice, bob, nameless]);
    renderAt("/");

    const links = within(await list().findByRole("list")).getAllByRole("link");
    expect(links.map((link) => link.getAttribute("href"))).toEqual([
      "/users/auth0%7Calice",
      "/users/auth0%7Cbob",
      "/users/auth0%7Ccarol",
    ]);
    expect(screen.getByText("Choose a User")).toBeInTheDocument();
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

  it("searches keeping the size", async () => {
    fakeApi([alice, bob]);
    renderAt("/users/auth0%7Cbob?page=2&size=5");

    fireEvent.change(await screen.findByRole("searchbox"), {
      target: { value: "bob" },
    });

    await vi.waitFor(() =>
      expect(router.replace).toHaveBeenCalledWith(
        "/users/auth0%7Cbob?q=bob&size=5",
        { scroll: false },
      ),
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

    expect(await screen.findByText("No Users match")).toBeVisible();
    expect(screen.getByText("You searched for “zed”.")).toBeVisible();

    fireEvent.click(screen.getByRole("button", { name: "Clear search" }));
    expect(router.replace).toHaveBeenCalledWith("/", { scroll: false });
  });

  it("says it couldn't load the Users, not why, and tries again", async () => {
    fakeApi([alice]).refuse(502, "Auth0 is down");
    renderAt("/");

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Couldn’t load Users",
    );
    expect(screen.queryByText(/Auth0 is down/)).toBeNull();

    fakeApi([alice]);
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await list().findByRole("link", { name: /Alice/ })).toBeVisible();
  });

  it("shows a search at once, keeping the old rows until its own come", async () => {
    const api = fakeApi([alice, bob]);
    renderAt("/");
    await list().findByRole("link", { name: /Alice/ });
    const release = api.hold();

    fireEvent.change(screen.getByRole("searchbox"), {
      target: { value: "bob" },
    });

    await vi.waitFor(() =>
      expect(list().getByRole("link", { name: /Bob/ })).toHaveAttribute(
        "href",
        "/users/auth0%7Cbob?q=bob",
      ),
    );
    expect(list().getByRole("link", { name: /Alice/ })).toBeVisible();
    release();
    await vi.waitFor(() =>
      expect(list().queryByRole("link", { name: /Alice/ })).toBeNull(),
    );
  });
});

describe("the list's pages", () => {
  it("links to the next page, keeping the search, but not back from the first", async () => {
    fakeApi(many);
    renderAt("/?q=user");

    const pages = within(await screen.findByRole("navigation"));
    expect(pages.getByText("1 to 10 of 25")).toBeVisible();
    expect(pages.getByRole("button", { name: "Previous page" })).toBeDisabled();
    expect(pages.getByRole("link", { name: "Next page" })).toHaveAttribute(
      "href",
      "/?q=user&page=2",
    );
  });

  it("links back from the last page, but not on", async () => {
    fakeApi(many);
    renderAt("/users/auth0%7C3?page=3");

    const pages = within(await screen.findByRole("navigation"));
    expect(await pages.findByText("21 to 25 of 25")).toBeVisible();
    expect(pages.getByRole("link", { name: "Previous page" })).toHaveAttribute(
      "href",
      "/users/auth0%7C3?page=2",
    );
    expect(pages.getByRole("button", { name: "Next page" })).toBeDisabled();
  });

  it("shows the last page for one past the end", async () => {
    fakeApi(many);
    renderAt("/?page=9");

    const pages = within(await screen.findByRole("navigation"));
    expect(await pages.findByText("21 to 25 of 25")).toBeVisible();
    expect(pages.getByRole("link", { name: "Previous page" })).toHaveAttribute(
      "href",
      "/?page=2",
    );
    expect(list().getByRole("link", { name: /User 24/ })).toBeVisible();
  });

  it("asks for as many to a page as the size says, keeping it in every link", async () => {
    const api = fakeApi(many);
    renderAt("/users/auth0%7C3?q=user&size=5");

    const pages = within(await screen.findByRole("navigation"));
    expect(pages.getByText("1 to 5 of 25")).toBeVisible();
    expect(api.requests[0].path).toBe("/api/users?q=user&size=5");
    expect(pages.getByRole("link", { name: "Next page" })).toHaveAttribute(
      "href",
      "/users/auth0%7C3?q=user&page=2&size=5",
    );
    expect(list().getByRole("link", { name: /User 0/ })).toHaveAttribute(
      "href",
      "/users/auth0%7C0?q=user&size=5",
    );
  });
});

/** The All / Administrators switch's links. */
function view() {
  return within(screen.getByRole("group", { name: "Show" }));
}

describe("the Administrators view", () => {
  it("shows All, linking to Administrators from the first page, keeping the search, size and User selected", async () => {
    fakeApi([alice, bob]);
    renderAt("/users/auth0%7Cbob?q=example&page=2&size=5");

    expect(view().getByRole("link", { name: "All" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(
      view().getByRole("link", { name: "Administrators" }),
    ).toHaveAttribute(
      "href",
      "/users/auth0%7Cbob?administrators=1&q=example&size=5",
    );
  });

  it("badges the Administrators among everyone", async () => {
    fakeApi([alice, bob], { administrators: ["Bob@example.com"] });
    renderAt("/");

    expect(await list().findByRole("link", { name: /Bob/ })).toHaveTextContent(
      "Administrator",
    );
    expect(list().getByRole("link", { name: /Alice/ })).not.toHaveTextContent(
      "Administrator",
    );
  });

  it("shows only the Administrators at ?administrators=1, then the emails with no User yet", async () => {
    const api = fakeApi([alice, bob, nameless], {
      administrators: ["bob@example.com", "ops@example.com"],
    });
    renderAt("/?administrators=1");

    expect(
      view().getByRole("link", { name: "Administrators" }),
    ).toHaveAttribute("aria-current", "page");
    expect(view().getByRole("link", { name: "All" })).toHaveAttribute(
      "href",
      "/",
    );
    const items = within(await list().findByRole("list")).getAllByRole(
      "listitem",
    );
    expect(items.map((item) => item.textContent)).toEqual([
      "Bob Bakerbob@example.comAdministratorBlocked",
      "ops@example.comNo User yetRemove",
    ]);
    expect(within(items[1]!).queryByRole("link")).toBeNull();
    expect(api.requests[0]!.path).toBe("/api/users?administrators=1");
  });

  it("searches and pages the Administrators, keeping the filter", async () => {
    fakeApi(many, {
      administrators: many.map((user) => user.email),
    });
    renderAt("/?administrators=1&q=user");

    const pages = within(await screen.findByRole("navigation"));
    expect(pages.getByText("1 to 10 of 25")).toBeVisible();
    expect(pages.getByRole("link", { name: "Next page" })).toHaveAttribute(
      "href",
      "/?administrators=1&q=user&page=2",
    );

    fireEvent.change(screen.getByRole("searchbox"), {
      target: { value: "user 1" },
    });
    await vi.waitFor(() =>
      expect(router.replace).toHaveBeenCalledWith(
        "/?administrators=1&q=user+1",
        { scroll: false },
      ),
    );
  });

  it("names a search that finds no Administrators", async () => {
    fakeApi([alice]);
    renderAt("/?administrators=1&q=zed");

    expect(await screen.findByText("No Administrators match")).toBeVisible();
    expect(screen.getByText("You searched for “zed”.")).toBeVisible();
  });

  it("says when there are no Administrators at all", async () => {
    fakeApi([alice]);
    renderAt("/?administrators=1");

    expect(await screen.findByText("No Administrators yet")).toBeVisible();
  });

  it("removes an email with no User yet, once confirmed, with a toast", async () => {
    const api = fakeApi([alice], { administrators: ["ops@example.com"] });
    renderAt("/?administrators=1");

    fireEvent.click(
      await list().findByRole("button", { name: "Remove ops@example.com" }),
    );
    const dialog = await screen.findByRole("dialog", {
      name: "Remove ops@example.com as an Administrator?",
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Remove" }));

    expect(await toast("status")).toHaveTextContent(
      "ops@example.com is no longer an Administrator",
    );
    expect(api.requests).toContainEqual({
      method: "DELETE",
      path: "/api/administrators/ops%40example.com",
      body: undefined,
    });
    await vi.waitFor(() =>
      expect(list().queryByText("ops@example.com")).toBeNull(),
    );
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("keeps the email, and says so in the dialog, when Access can't remove it", async () => {
    const api = fakeApi([alice], { administrators: ["ops@example.com"] });
    renderAt("/?administrators=1");

    fireEvent.click(
      await list().findByRole("button", { name: "Remove ops@example.com" }),
    );
    api.refuse(
      503,
      "FGA is unavailable",
      "/api/administrators/ops%40example.com",
    );
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Remove" }));

    expect(await within(dialog).findByRole("alert")).toHaveTextContent(
      "Couldn’t remove ops@example.com as an Administrator: something went wrong. Try again.",
    );
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    await vi.waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(list().getByText("ops@example.com")).toBeVisible();
  });

  it("can't remove an email without managing Administrators", async () => {
    fakeApi([alice], {
      administrators: ["ops@example.com"],
      canManageAdministrators: false,
    });
    renderAt("/?administrators=1");

    expect(
      await list().findByRole("button", { name: "Remove ops@example.com" }),
    ).toBeDisabled();
  });
});

describe("inviting from the App header", () => {
  it("offers Invite user, linking to the Invite page and keeping the search", async () => {
    fakeApi([alice]);
    renderAt("/?q=a&page=2");

    expect(
      within(screen.getByRole("banner")).getByRole("link", {
        name: "Invite user",
      }),
    ).toHaveAttribute("href", "/users/new?q=a&page=2");
    // It's the App header's alone: the list column has no Invite of its own.
    expect(list().queryByRole("link", { name: /Invite/ })).toBeNull();
  });

  it("keeps Invite user while the Invite page is open", async () => {
    fakeApi([alice]);
    renderAt("/users/new");

    expect(
      within(screen.getByRole("banner")).getByRole("link", {
        name: "Invite user",
      }),
    ).toBeInTheDocument();
  });
});

describe("Access's App header", () => {
  it("heads the page with Access, its one h1, the list still labelled", async () => {
    fakeApi([alice]);
    renderAt("/");

    const banner = within(screen.getByRole("banner"));
    expect(
      banner.getByRole("heading", { level: 1, name: "Access" }),
    ).toBeInTheDocument();
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    // The list column's own heading is gone; it's still named.
    await list().findByRole("list");
    expect(list().queryByRole("heading")).not.toBeInTheDocument();
  });

  it("starts the list column with the All or Administrators switch, the search below it", () => {
    fakeApi([alice]);
    renderAt("/");

    const search = list().getByRole("searchbox", { name: "Search Users" });
    const show = list().getByRole("group", { name: "Show" });
    expect(
      show.compareDocumentPosition(search) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });
});

// Narrow, the list and the pane beside it take turns: jsdom has no
// stylesheet, so these look at the class that hides one.
describe("on a narrow screen", () => {
  it("shows the list, not the pane, at /", () => {
    fakeApi([alice]);
    renderAt("/");

    expect(screen.getByRole("region", { name: "Users" })).not.toHaveClass(
      "hidden",
    );
    expect(screen.getByRole("region", { name: "Selected User" })).toHaveClass(
      "hidden",
    );
  });

  it.each(["/users/auth0%7Calice", "/users/new"])(
    "hides the list at %s",
    (url) => {
      fakeApi([alice]);
      renderAt(url);

      expect(screen.getByRole("region", { name: "Users" })).toHaveClass(
        "hidden",
      );
      expect(
        screen.getByRole("region", { name: "Selected User" }),
      ).not.toHaveClass("hidden");
    },
  );

  it("leads back to the list, keeping its search, and on to the next User", async () => {
    fakeApi([alice, bob]);
    renderAt("/users/auth0%7Calice?q=example");

    expect(
      await screen.findByRole("link", { name: "Next User" }),
    ).toHaveAttribute("href", "/users/auth0%7Cbob?q=example");
    expect(screen.getByRole("link", { name: "Back to Users" })).toHaveAttribute(
      "href",
      "/?q=example",
    );
  });
});
