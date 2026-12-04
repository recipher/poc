import type { Page, Response } from "@playwright/test";

import { isolatedWorkerUrl as worker, urls } from "../playwright.config";
import { clients, stubUrl } from "../stub/config.ts";
import { apps, appIn, frameUrl, open } from "./frames";
import { expect, isSignedOut, signInAtStub, test, user } from "./test";
import { aliceChen } from "./workers";

const alice = user("alice");
const large = { width: 1280, height: 800 };
const small = { width: 390, height: 844 };

/**
 * Every response from the Isolated Worker's server itself: its pages, its
 * sign-in's `/auth/*`, and its data requests. Not Vite's modules and assets,
 * which no middleware sees.
 */
function served(page: Page) {
  const responses: Response[] = [];
  page.on("response", (response) => {
    const type = response.request().resourceType();
    if (
      response.url().startsWith(worker) &&
      (type === "document" || response.url().includes(".data"))
    ) {
      responses.push(response);
    }
  });
  return responses;
}

/** Every URL the whole window asks for, from now on. */
function topLevelRequests(page: Page) {
  const requests: URL[] = [];
  page.on("request", (request) => {
    if (request.frame() === page.mainFrame()) {
      requests.push(new URL(request.url()));
    }
  });
  return requests;
}

test.describe("an App in Isolation", () => {
  test("shows its page itself, inside the navigation and header, not a Bridge", async ({
    page,
  }) => {
    await page.setViewportSize(large);
    await page.goto(`${worker}/`);

    await expect(page.getByRole("heading", { name: "Workers" })).toBeVisible();
    await expect(apps(page)).toBeVisible();
    await expect(
      page.locator("header").getByRole("button", { name: alice.name }),
    ).toBeVisible();
    await expect(page.locator("iframe")).toHaveCount(0);
    await expect(page).toHaveURL(`${worker}/`);
  });

  test("signs in when opened at the localhost its dev server prints, at its own URL", async ({
    page,
  }) => {
    const path = `/workers/${aliceChen.id}?tab=jobs`;
    await page.goto(`http://localhost:${new URL(worker).port}${path}`);

    await expect(
      page.getByRole("heading", { name: aliceChen.name }),
    ).toBeVisible();
    await expect(page).toHaveURL(`${worker}${path}`);
  });

  test("shows the User's email and Sign out in the User menu", async ({
    page,
  }) => {
    await page.setViewportSize(large);
    await page.goto(`${worker}/`);
    const menu = page.getByRole("menu");

    await open(
      page.locator("header").getByRole("button", { name: alice.name }),
      menu,
    );

    await expect(menu.getByText(alice.email)).toBeVisible();
    await expect(
      menu.getByRole("menuitem", { name: "Sign out" }),
    ).toBeVisible();
  });

  test("shows the User's name, email and Sign out in the sheet on a small screen", async ({
    page,
  }) => {
    await page.setViewportSize(small);
    await page.goto(`${worker}/`);
    const sheet = page.getByRole("dialog");

    await open(
      page
        .locator("header")
        .getByRole("button", { name: `Account: ${alice.name}` }),
      sheet,
    );

    await expect(
      sheet.getByRole("heading", { name: alice.name }),
    ).toBeVisible();
    await expect(sheet.getByText(alice.email)).toBeVisible();
    await expect(sheet.getByRole("button", { name: "Sign out" })).toBeVisible();
  });

  test("marks its own entry current, leading to its `/`, and the other Apps' inert", async ({
    page,
  }) => {
    await page.setViewportSize(large);
    await page.goto(`${worker}/workers`);
    const nav = apps(page);

    const own = nav.getByRole("link", { name: "Worker" });
    await expect(own).toHaveAttribute("aria-current", "page");
    await expect(own).toHaveAttribute("href", "/");

    for (const name of ["Home", "Account"]) {
      const entry = nav.getByRole("link", { name });
      await expect(entry).toHaveAttribute("aria-disabled", "true");
      await expect(entry).not.toHaveAttribute("href");
      await expect(entry).not.toHaveAttribute("aria-current");
    }

    // Hovered until it shows: a hover before the page hydrates does nothing.
    const tooltip = page.getByRole("tooltip");
    await expect(async () => {
      await page.mouse.move(0, 0);
      await nav.getByRole("listitem").filter({ hasText: "Home" }).hover();
      await expect(tooltip).toBeVisible({ timeout: 1000 });
    }).toPass();
    await expect(tooltip).toHaveText("Not running in Isolation");

    await own.click();
    await expect(page).toHaveURL(`${worker}/`);
  });

  test("shows a missing page inside the navigation and header", async ({
    page,
  }) => {
    await page.setViewportSize(large);
    // Signed in first, so the response is the page's, not sign-in's.
    await page.goto(`${worker}/`);
    const response = await page.goto(`${worker}/nope`);

    expect(response?.status()).toBe(404);
    await expect(page.getByRole("heading", { name: "404" })).toBeVisible();
    await expect(apps(page)).toBeVisible();
    await expect(
      page.locator("header").getByRole("button", { name: alice.name }),
    ).toBeVisible();
  });

  test("lets nothing frame any of its responses, sign-in's included", async ({
    page,
  }) => {
    const responses = served(page);

    // Signs in on the way: the page, `/auth/login` and `/auth/callback`.
    await page.goto(`${worker}/`);
    await expect(page.getByRole("heading", { name: "Workers" })).toBeVisible();
    // A data request, once the page has hydrated and navigates client-side.
    await page.waitForLoadState("networkidle");
    await page.getByRole("link", { name: "Alice Chen" }).click();
    await expect(
      page.getByRole("heading", { name: "Alice Chen" }),
    ).toBeVisible();
    await page.goto(`${worker}/nope`);

    const paths = responses.map((response) => new URL(response.url()).pathname);
    expect(paths).toEqual(
      expect.arrayContaining(["/", "/auth/login", "/auth/callback", "/nope"]),
    );
    expect(paths.some((path) => path.endsWith(".data"))).toBe(true);
    for (const response of responses) {
      expect(
        response.headers()["content-security-policy"],
        response.url(),
      ).toBe("frame-ancestors 'none'");
    }
  });

  test("signs out itself, ending the Session for every package, and lands at its own sign-in", async ({
    page,
    context,
  }) => {
    await page.setViewportSize(large);
    const sid = await signInAtStub(context, "alice");
    // Another package signed in to the same Session.
    const other = await context.newPage();
    await other.goto(`${urls.shell}/home`);
    await expect(appIn(other).getByTestId("user")).toHaveText(alice.name);
    await page.goto(`${worker}/`);
    await expect(page.getByRole("heading", { name: "Workers" })).toBeVisible();
    const visited = topLevelRequests(page);

    const menu = page.getByRole("menu");
    await open(
      page.locator("header").getByRole("button", { name: alice.name }),
      menu,
    );
    await menu.getByRole("menuitem", { name: "Sign out" }).click();

    // At the stub's sign-in, for the Worker's own sign-in.
    await expect(page).toHaveURL((url) => url.href.startsWith(stubUrl));
    await expect(
      page.getByRole("heading", { name: "Sign in as…" }),
    ).toBeVisible();
    expect(await isSignedOut(context, sid)).toBe(true);
    const logout = visited.find(
      (url) => url.origin + url.pathname === `${stubUrl}/oidc/logout`,
    );
    expect(logout?.searchParams.get("client_id")).toBe(clients.worker.clientId);
    expect(logout?.searchParams.get("post_logout_redirect_uri")).toBe(
      `${worker}/`,
    );
    const authorize = visited.find(
      (url) => url.origin + url.pathname === `${stubUrl}/authorize`,
    );
    expect(authorize?.searchParams.get("redirect_uri")).toBe(
      `${worker}/auth/callback`,
    );

    // The Shell's own cookie is ended by the record, not by the stub.
    await other.reload();
    await expect(other).toHaveURL((url) => url.href.startsWith(stubUrl));
  });

  test("refuses to be framed, even by the Shell", async ({ page }) => {
    // Signed in at the top level first, so the frame asks for the page itself.
    await page.goto(`${worker}/`);
    await expect(page.getByRole("heading", { name: "Workers" })).toBeVisible();
    await page.route(`${urls.shell}/elsewhere`, (route) =>
      route.fulfill({
        contentType: "text/html",
        body: `<iframe src="${worker}/"></iframe>`,
      }),
    );

    await page.goto(`${urls.shell}/elsewhere`);

    await expect.poll(() => frameUrl(page, worker)).toBeUndefined();
  });
});
