import type { FrameLocator, Page } from "@playwright/test";

import { urls } from "../playwright.config";
import { stubUrl } from "../stub/config.ts";
import { appIn, bridged, open } from "./frames";
import { expect, test, user } from "./test";

// An Administrator lists, searches and views Users in Access, the list
// beside the User selected, through its
// `/api/*` and the stub's fake Management API, which holds alice, bob and
// sixty Members (`stub/management.ts`).

const alice = user("alice");
const bob = user("bob");

/** The list of Users, an item per User. */
function list(app: FrameLocator) {
  return app.getByRole("region", { name: "Users", exact: true });
}

function rows(app: FrameLocator) {
  return list(app).getByRole("listitem");
}

function row(app: FrameLocator, name: string) {
  return rows(app).filter({ hasText: name });
}

/** The pane beside the list, showing the User selected. */
function selected(app: FrameLocator) {
  return app.getByRole("region", { name: "Selected User" });
}

test.describe("the list of Users", () => {
  test("is where Access's entry lands, with name, email and blocked, and no User selected", async ({
    page,
  }) => {
    await page.goto(`${urls.shell}/access`);
    const app = appIn(page);

    await expect(
      app.getByRole("heading", { level: 1, name: "Access" }),
    ).toBeVisible();
    await expect(page).toHaveURL(`${urls.shell}/access`);
    await expect(page).toHaveTitle("Users");
    await expect(row(app, alice.name)).toContainText(alice.email);
    await expect(row(app, alice.name)).not.toContainText("Blocked");
    await expect(selected(app)).toHaveText("Select a User");
  });

  test("shows 10 Users to a page", async ({ page }) => {
    await page.goto(`${urls.shell}/access`);
    const app = appIn(page);

    await expect(row(app, alice.name)).toBeVisible();
    await expect(rows(app)).toHaveCount(10);
  });

  test("searches, with the search in the Shell URL, surviving a reload", async ({
    page,
  }) => {
    await page.goto(`${urls.shell}/access`);
    const app = appIn(page);
    await expect(row(app, alice.name)).toBeVisible();
    // Access has hydrated once it has reported its Location: typed before,
    // the search is lost.
    await expect(page).toHaveTitle("Users");

    await app.getByRole("searchbox", { name: "Search Users" }).fill("okafor");

    await expect(page).toHaveURL(`${urls.shell}/access?q=okafor`);
    await expect(row(app, bob.name)).toBeVisible();
    await expect(rows(app)).toHaveCount(1);

    await page.reload();

    await expect(row(appIn(page), bob.name)).toBeVisible();
    await expect(rows(appIn(page))).toHaveCount(1);
    await expect(
      appIn(page).getByRole("searchbox", { name: "Search Users" }),
    ).toHaveValue("okafor");
  });

  test("says when nothing matches", async ({ page }) => {
    await page.goto(`${urls.shell}/access?q=nobody-like-this`);

    await expect(appIn(page).getByText("No Users match")).toBeVisible();
  });

  test("pages through a search, as many to a page as the size says, with both in the Shell URL, surviving a reload", async ({
    page,
  }) => {
    await page.goto(`${urls.shell}/access?q=member&size=20`);
    const app = appIn(page);
    await expect(app.getByText("Page 1 of 3")).toBeVisible();
    await expect(row(app, "Member 01")).toBeVisible();

    await app.getByRole("link", { name: "Next page" }).click();

    await expect(page).toHaveURL(
      `${urls.shell}/access?q=member&page=2&size=20`,
    );
    await expect(app.getByText("Page 2 of 3")).toBeVisible();
    await expect(row(app, "Member 21")).toBeVisible();
    await expect(row(app, "Member 01")).toHaveCount(0);
    await expect(rows(app)).toHaveCount(20);

    await app.getByRole("link", { name: "Next page" }).click();

    await expect(page).toHaveURL(
      `${urls.shell}/access?q=member&page=3&size=20`,
    );
    await expect(app.getByText("Page 3 of 3")).toBeVisible();
    await expect(row(app, "Member 60")).toBeVisible();
    await expect(app.getByRole("button", { name: "Next page" })).toBeDisabled();

    await page.reload();

    await expect(appIn(page).getByText("Page 3 of 3")).toBeVisible();
    await expect(row(appIn(page), "Member 60")).toBeVisible();

    await appIn(page).getByRole("link", { name: "Previous page" }).click();

    await expect(page).toHaveURL(
      `${urls.shell}/access?q=member&page=2&size=20`,
    );
    await expect(row(appIn(page), "Member 21")).toBeVisible();
  });

  test("shows the last page for one past the end", async ({ page }) => {
    await page.goto(`${urls.shell}/access?q=member&page=99`);
    const app = appIn(page);

    await expect(app.getByText("Page 6 of 6")).toBeVisible();
    await expect(row(app, "Member 60")).toBeVisible();
    await expect(rows(app)).toHaveCount(10);
  });

  test("keeps its search and page at Access's Own URL", async ({ page }) => {
    await page.goto(`${urls.access}/?q=member&page=2`);
    const { app } = bridged(page);

    await expect(row(app, "Member 11")).toBeVisible();
    await expect(page).toHaveURL(`${urls.access}/?q=member&page=2`);
  });

  test("is still reached at /users, which keeps its search and page", async ({
    page,
  }) => {
    await page.goto(`${urls.shell}/access/users?q=member&page=2`);

    await expect(row(appIn(page), "Member 11")).toBeVisible();
    await expect(page).toHaveURL(`${urls.shell}/access?q=member&page=2`);
  });
});

test.describe("a User, beside the list", () => {
  test("opens from the list at its own address, keeping the search", async ({
    page,
  }) => {
    await page.goto(`${urls.shell}/access?q=okafor`);
    const app = appIn(page);

    await app.getByRole("link", { name: bob.name }).click();

    await expect(page).toHaveURL(`${urls.shell}/access/users/bob?q=okafor`);
    await expect(
      selected(app).getByRole("heading", { name: bob.name }),
    ).toBeVisible();
    await expect(page).toHaveTitle(bob.name);
    await expect(
      list(app).getByRole("link", { name: bob.name }),
    ).toHaveAttribute("aria-current", "page");
  });

  test("stays open while searching and paging the list", async ({ page }) => {
    await page.goto(`${urls.shell}/access/users/bob`);
    const app = appIn(page);
    await expect(
      selected(app).getByRole("heading", { name: bob.name }),
    ).toBeVisible();
    // Access has hydrated once it has reported its Location.
    await expect(page).toHaveTitle(bob.name);

    await app.getByRole("searchbox", { name: "Search Users" }).fill("member");

    await expect(page).toHaveURL(`${urls.shell}/access/users/bob?q=member`);
    await expect(row(app, "Member 01")).toBeVisible();

    await app.getByRole("link", { name: "Next page" }).click();

    await expect(page).toHaveURL(
      `${urls.shell}/access/users/bob?q=member&page=2`,
    );
    await expect(row(app, "Member 11")).toBeVisible();
    await expect(
      selected(app).getByRole("heading", { name: bob.name }),
    ).toBeVisible();
  });

  test("shows their details in the header: email, verified, name, created, last sign-in, sign-in count and user id", async ({
    page,
  }) => {
    await page.goto(`${urls.shell}/access/users/bob`);
    const header = selected(appIn(page)).locator("header");

    await expect(header.getByRole("heading", { name: bob.name })).toBeVisible();
    await expect(header.getByText(bob.email)).toBeVisible();
    await expect(header.getByText("Email verified")).toBeVisible();
    await expect(header.getByText("Blocked")).toHaveCount(0);
    await expect(header.getByRole("term")).toHaveText([
      "Name",
      "Created",
      "Last sign-in",
      "Sign-ins",
      "User id",
    ]);
    await expect(header.getByRole("definition")).toHaveText([
      bob.name,
      /1 Jan 2026/,
      "Never",
      "0",
      "bob",
    ]);
  });

  test("opens a User whose id has a connection prefix, and survives a reload", async ({
    page,
  }) => {
    await page.goto(`${urls.shell}/access?q=member`);
    await appIn(page).getByRole("link", { name: "Member 07" }).click();

    await expect(page).toHaveURL(
      `${urls.shell}/access/users/auth0%7Cmember07?q=member`,
    );
    await expect(
      appIn(page).getByRole("definition").filter({ hasText: "auth0|member07" }),
    ).toBeVisible();

    await page.reload();

    await expect(
      selected(appIn(page)).getByRole("heading", { name: "Member 07" }),
    ).toBeVisible();
    await expect(
      list(appIn(page)).getByRole("link", { name: "Member 07" }),
    ).toHaveAttribute("aria-current", "page");
  });

  test("says a name is Not set when the User has none, and is headed by their email", async ({
    page,
  }) => {
    // Auth0 gives someone created without a name their email as one.
    await page.goto(`${urls.shell}/access/users/auth0%7Cnameless`);
    const app = appIn(page);

    await expect(
      selected(app).getByRole("heading", { name: "nameless@example.com" }),
    ).toBeVisible();
    await expect(page).toHaveTitle("nameless@example.com");
    await expect(
      app
        .getByRole("term")
        .filter({ hasText: /^Name$/ })
        .locator("xpath=following-sibling::dd[1]"),
    ).toHaveText("Not set");
  });

  test("says so for a User who doesn't exist, beside the list", async ({
    page,
  }) => {
    await page.goto(`${urls.shell}/access/users/nobody`);
    const app = appIn(page);

    await expect(selected(app).getByText("No such User")).toBeVisible();
    await expect(row(app, alice.name)).toBeVisible();
    await expect(page).toHaveTitle("Users");
  });

  test("opens on their Permissions tab, with no Details tab, keeping the search", async ({
    page,
  }) => {
    await page.goto(`${urls.shell}/access/users/bob?q=okafor`);
    const app = appIn(page);
    const tabs = selected(app).getByRole("navigation", { name: "User" });

    await expect(tabs.getByRole("link")).toHaveText([
      "Permissions",
      "Sign-ins",
    ]);
    await expect(
      tabs.getByRole("link", { name: "Permissions" }),
    ).toHaveAttribute("aria-current", "page");
    await expect(tabs.getByRole("link", { name: "Sign-ins" })).toHaveAttribute(
      "href",
      /\/users\/bob\/sign-ins\?q=okafor$/,
    );
    await expect(
      selected(app).getByRole("switch", { name: "Administrator" }),
    ).toBeVisible();
    await expect(page).toHaveTitle(bob.name);
  });

  // The stub keeps no logs: Auth0's log search lags a few seconds behind a
  // Sign-in, so real entries would make this flaky.
  test("shows their Sign-ins on the Sign-ins tab", async ({ page }) => {
    await page.goto(`${urls.shell}/access/users/bob/sign-ins`);
    const app = appIn(page);

    await expect(
      selected(app).getByRole("heading", { name: bob.name }),
    ).toBeVisible();
    await expect(
      selected(app)
        .getByRole("navigation", { name: "User" })
        .getByRole("link", { name: "Sign-ins" }),
    ).toHaveAttribute("aria-current", "page");
    await expect(
      selected(app).getByText("No sign-ins in the time Auth0 keeps them"),
    ).toBeVisible();
  });
});

test.describe("narrow", () => {
  test.use({ viewport: { width: 600, height: 800 } });

  test("shows the list or the User, and goes back to the list with its search", async ({
    page,
  }) => {
    await page.goto(`${urls.shell}/access?q=okafor`);
    const app = appIn(page);
    await expect(row(app, bob.name)).toBeVisible();
    await expect(selected(app)).toBeHidden();

    await app.getByRole("link", { name: bob.name }).click();

    await expect(
      selected(app).getByRole("heading", { name: bob.name }),
    ).toBeVisible();
    await expect(list(app)).toBeHidden();

    await app.getByRole("link", { name: "All Users" }).click();

    await expect(page).toHaveURL(`${urls.shell}/access?q=okafor`);
    await expect(row(app, bob.name)).toBeVisible();
    await expect(selected(app)).toBeHidden();
  });
});

/** Every request Access's pages make to its `/api/*`. */
function apiRequests(page: Page) {
  const requests: string[] = [];
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (url.origin === urls.access && url.pathname.startsWith("/api/")) {
      requests.push(url.pathname + url.search);
    }
  });
  return requests;
}

/** The innermost frame showing Access. */
function accessFrame(page: Page) {
  const frame = page
    .frames()
    .filter((frame) => frame.url().startsWith(urls.access))
    .at(-1);
  if (!frame) throw new Error("no Access frame");
  return frame;
}

test.describe("returning to the tab", () => {
  for (const event of ["visibilitychange", "focus"] as const) {
    test(`refetches the list on ${event}`, async ({ page }) => {
      const requests = apiRequests(page);
      await page.goto(`${urls.shell}/access`);
      await expect(row(appIn(page), alice.name)).toBeVisible();
      // Access has hydrated, and listens, once it has reported its Location.
      await expect(page).toHaveTitle("Users");
      const before = requests.length;

      await accessFrame(page).evaluate((type) => {
        // A real visibilitychange fires at the document and bubbles to the
        // window, where TanStack Query listens.
        const target = type === "focus" ? window : document;
        target.dispatchEvent(new Event(type, { bubbles: true }));
      }, event);

      await expect.poll(() => requests.length).toBeGreaterThan(before);
      expect(requests.at(-1)).toBe("/api/users");
    });
  }

  test("refetches a User's page", async ({ page }) => {
    const requests = apiRequests(page);
    await page.goto(`${urls.shell}/access/users/bob`);
    await expect(
      appIn(page).getByRole("heading", { name: bob.name }),
    ).toBeVisible();
    await expect(page).toHaveTitle(bob.name);
    const before = requests.length;

    await accessFrame(page).evaluate(() =>
      document.dispatchEvent(new Event("visibilitychange", { bubbles: true })),
    );

    // The list beside them refetches too, in no set order.
    await expect.poll(() => requests.slice(before)).toContain("/api/users/bob");
  });
});

test.describe("after the Session ends", () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test("an API call reloads the page into sign-in", async ({
    page,
    context,
  }) => {
    const other = await context.newPage();
    await other.goto(`${urls.shell}/access`);
    await expect(row(appIn(other), alice.name)).toBeVisible();
    await expect(other).toHaveTitle("Users");

    // Signs out from the Shell in another tab, which ends Access's Session.
    await page.goto(`${urls.shell}/home`);
    const menu = page.getByRole("menu");
    await open(
      page.locator("header").getByRole("button", { name: alice.name }),
      menu,
    );
    await menu.getByRole("menuitem", { name: "Sign out" }).click();
    await expect(page).toHaveURL((url) => url.href.startsWith(stubUrl));

    // Access refetches when its tab is looked at again: its API answers 401,
    // and the page reloads, which can't sign in silently any more.
    const frame = accessFrame(other);
    await frame
      .evaluate(() =>
        document.dispatchEvent(
          new Event("visibilitychange", { bubbles: true }),
        ),
      )
      .catch(() => {
        // Already navigating away.
      });

    await expect(other).toHaveURL((url) => url.href.startsWith(stubUrl));
    await expect(
      other.getByRole("heading", { name: "Sign in as…" }),
    ).toBeVisible();
  });
});

test.describe("a User who isn't an Administrator", () => {
  test.use({ user: "bob" });

  test("gets 403 from every call to Access's API", async ({ page }) => {
    // Access's Own URL signs bob in to Access at the top level and serves the
    // Bridge, on Access's origin, before the Shell says not found.
    await page.goto(`${urls.access}/`);
    await expect(
      bridged(page).core.getByText("Not found", { exact: true }),
    ).toBeVisible();

    const statuses = await page.evaluate(async () =>
      Promise.all(
        ["/api/users", "/api/users?q=alice&page=2", "/api/users/alice"].map(
          async (path) => (await fetch(path)).status,
        ),
      ),
    );

    expect(statuses).toEqual([403, 403, 403]);
  });
});

test.describe("signed out", () => {
  test.use({ user: null });

  test("a call to Access's API gets 401", async ({ page }) => {
    // Any page on Access's origin, without signing in: sign-in's own.
    await page.goto(`${urls.access}/auth/nope`);

    const status = await page.evaluate(
      async () => (await fetch("/api/users")).status,
    );

    expect(status).toBe(401);
  });
});
