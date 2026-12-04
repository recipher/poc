import type { FrameLocator, Page } from "@playwright/test";

import { urls } from "../playwright.config";
import { stubUrl } from "../stub/config.ts";
import { appIn, bridged, open } from "./frames";
import { expect, test, user } from "./test";

// An Administrator lists, searches and views Users in Admin, through its
// `/api/*` and the stub's fake Management API, which holds alice, bob and
// sixty Members (`stub/management.ts`).

const alice = user("alice");
const bob = user("bob");

/** The list of Users, as a table with a row per User. */
function rows(app: FrameLocator) {
  return app.getByRole("table").getByRole("row");
}

function row(app: FrameLocator, name: string) {
  return rows(app).filter({ hasText: name });
}

test.describe("the list of Users", () => {
  test("is where Admin's entry lands, with name, email, blocked and last sign-in", async ({
    page,
  }) => {
    await page.goto(`${urls.shell}/admin`);
    const app = appIn(page);

    await expect(app.getByRole("heading", { name: "Users" })).toBeVisible();
    await expect(page).toHaveURL(`${urls.shell}/admin/users`);
    await expect(page).toHaveTitle("Users");
    const header = rows(app).first();
    for (const column of ["Name", "Email", "Blocked", "Last sign-in"]) {
      await expect(
        header.getByRole("columnheader", { name: column }),
      ).toBeVisible();
    }
    await expect(row(app, alice.name)).toContainText(alice.email);
    await expect(row(app, alice.name)).toContainText("No");
    // Seeded as never having signed in at the stub's Management API.
    await expect(row(app, "Member 07")).toContainText("Never");
  });

  test("shows 50 Users to a page", async ({ page }) => {
    await page.goto(`${urls.shell}/admin/users`);
    const app = appIn(page);

    await expect(row(app, alice.name)).toBeVisible();
    // A header row, and one per User.
    await expect(rows(app)).toHaveCount(51);
  });

  test("searches, with the search in the Shell URL, surviving a reload", async ({
    page,
  }) => {
    await page.goto(`${urls.shell}/admin/users`);
    const app = appIn(page);
    await expect(row(app, alice.name)).toBeVisible();

    await app.getByRole("searchbox", { name: "Search Users" }).fill("okafor");

    await expect(page).toHaveURL(`${urls.shell}/admin/users?q=okafor`);
    await expect(row(app, bob.name)).toBeVisible();
    await expect(rows(app)).toHaveCount(2);

    await page.reload();

    await expect(row(appIn(page), bob.name)).toBeVisible();
    await expect(rows(appIn(page))).toHaveCount(2);
    await expect(
      appIn(page).getByRole("searchbox", { name: "Search Users" }),
    ).toHaveValue("okafor");
  });

  test("says when nothing matches", async ({ page }) => {
    await page.goto(`${urls.shell}/admin/users?q=nobody-like-this`);

    await expect(appIn(page).getByText("No Users match")).toBeVisible();
  });

  test("pages through a search, with the page in the Shell URL, surviving a reload", async ({
    page,
  }) => {
    await page.goto(`${urls.shell}/admin/users?q=member`);
    const app = appIn(page);
    await expect(app.getByText("Page 1 of 2")).toBeVisible();
    await expect(row(app, "Member 01")).toBeVisible();

    await app.getByRole("link", { name: "Next page" }).click();

    await expect(page).toHaveURL(`${urls.shell}/admin/users?q=member&page=2`);
    await expect(app.getByText("Page 2 of 2")).toBeVisible();
    await expect(row(app, "Member 60")).toBeVisible();
    await expect(row(app, "Member 01")).toHaveCount(0);
    await expect(rows(app)).toHaveCount(11);

    await page.reload();

    await expect(appIn(page).getByText("Page 2 of 2")).toBeVisible();
    await expect(row(appIn(page), "Member 60")).toBeVisible();

    await appIn(page).getByRole("link", { name: "Previous page" }).click();

    await expect(page).toHaveURL(`${urls.shell}/admin/users?q=member`);
    await expect(row(appIn(page), "Member 01")).toBeVisible();
  });

  test("keeps its search and page at Admin's Own URL", async ({ page }) => {
    await page.goto(`${urls.admin}/users?q=member&page=2`);
    const { app } = bridged(page);

    await expect(row(app, "Member 60")).toBeVisible();
    await expect(page).toHaveURL(`${urls.admin}/users?q=member&page=2`);
  });
});

test.describe("a User's page", () => {
  test("opens from the list, at its own address", async ({ page }) => {
    await page.goto(`${urls.shell}/admin/users?q=okafor`);
    const app = appIn(page);

    await app.getByRole("link", { name: bob.name }).click();

    await expect(page).toHaveURL(`${urls.shell}/admin/users/bob`);
    await expect(app.getByRole("heading", { name: bob.name })).toBeVisible();
  });

  test("shows name, email, verified, blocked, created, last sign-in, sign-in count and user id", async ({
    page,
  }) => {
    await page.goto(`${urls.shell}/admin/users/bob`);
    const app = appIn(page);

    await expect(app.getByRole("heading", { name: bob.name })).toBeVisible();
    const details = app.getByRole("definition");
    const field = (term: string) =>
      app.getByRole("term").getByText(term, { exact: true });
    for (const term of [
      "Name",
      "Email",
      "Email verified",
      "Blocked",
      "Created",
      "Last sign-in",
      "Sign-ins",
      "User id",
    ]) {
      await expect(field(term)).toBeVisible();
    }
    await expect(details).toContainText([
      bob.name,
      bob.email,
      "Yes",
      "No",
      "1 Jan 2026",
      "Never",
      "0",
      "bob",
    ]);
  });

  test("opens a User whose id has a connection prefix, and survives a reload", async ({
    page,
  }) => {
    await page.goto(`${urls.shell}/admin/users?q=member`);
    await appIn(page).getByRole("link", { name: "Member 07" }).click();

    await expect(page).toHaveURL(`${urls.shell}/admin/users/auth0%7Cmember07`);
    await expect(
      appIn(page).getByRole("definition").filter({ hasText: "auth0|member07" }),
    ).toBeVisible();

    await page.reload();

    await expect(
      appIn(page).getByRole("heading", { name: "Member 07" }),
    ).toBeVisible();
  });

  test("says so for a User who doesn't exist", async ({ page }) => {
    await page.goto(`${urls.shell}/admin/users/nobody`);

    await expect(appIn(page).getByText("No such User")).toBeVisible();
  });
});

/** Every request Admin's pages make to its `/api/*`. */
function apiRequests(page: Page) {
  const requests: string[] = [];
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (url.origin === urls.admin && url.pathname.startsWith("/api/")) {
      requests.push(url.pathname + url.search);
    }
  });
  return requests;
}

/** The innermost frame showing Admin. */
function adminFrame(page: Page) {
  const frame = page
    .frames()
    .filter((frame) => frame.url().startsWith(urls.admin))
    .at(-1);
  if (!frame) throw new Error("no Admin frame");
  return frame;
}

test.describe("returning to the tab", () => {
  for (const event of ["visibilitychange", "focus"] as const) {
    test(`refetches the list on ${event}`, async ({ page }) => {
      const requests = apiRequests(page);
      await page.goto(`${urls.shell}/admin/users`);
      await expect(row(appIn(page), alice.name)).toBeVisible();
      const before = requests.length;

      await adminFrame(page).evaluate((type) => {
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
    await page.goto(`${urls.shell}/admin/users/bob`);
    await expect(
      appIn(page).getByRole("heading", { name: bob.name }),
    ).toBeVisible();
    const before = requests.length;

    await adminFrame(page).evaluate(() =>
      document.dispatchEvent(new Event("visibilitychange", { bubbles: true })),
    );

    await expect.poll(() => requests.length).toBeGreaterThan(before);
    expect(requests.at(-1)).toBe("/api/users/bob");
  });
});

test.describe("after the Session ends", () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test("an API call reloads the page into sign-in", async ({
    page,
    context,
  }) => {
    const other = await context.newPage();
    await other.goto(`${urls.shell}/admin/users`);
    await expect(row(appIn(other), alice.name)).toBeVisible();

    // Signs out from the Shell in another tab, which ends Admin's Session.
    await page.goto(`${urls.shell}/home`);
    const menu = page.getByRole("menu");
    await open(
      page.locator("header").getByRole("button", { name: alice.name }),
      menu,
    );
    await menu.getByRole("menuitem", { name: "Sign out" }).click();
    await expect(page).toHaveURL((url) => url.href.startsWith(stubUrl));

    // Admin refetches when its tab is looked at again: its API answers 401,
    // and the page reloads, which can't sign in silently any more.
    const frame = adminFrame(other);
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

  test("gets 403 from every call to Admin's API", async ({ page }) => {
    // Admin's Own URL signs bob in to Admin at the top level and serves the
    // Bridge, on Admin's origin, before the Shell says not found.
    await page.goto(`${urls.admin}/users`);
    await expect(
      bridged(page).core.getByRole("heading", { name: "404" }),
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

  test("a call to Admin's API gets 401", async ({ page }) => {
    // Any page on Admin's origin, without signing in: sign-in's own.
    await page.goto(`${urls.admin}/auth/nope`);

    const status = await page.evaluate(
      async () => (await fetch("/api/users")).status,
    );

    expect(status).toBe(401);
  });
});
