import type { FrameLocator, Page } from "@playwright/test";

import { urls } from "../playwright.config";
import { stubUrl } from "../stub/config.ts";
import { appIn, bridged } from "./frames";
import { expect, signInAtStub, test, user } from "./test";
import { aliceChen } from "./workers";

/** Each App, its title, and where its `/` lands. */
const apps = [
  ["home", "Home", "/"],
  ["worker", "Workers", "/"],
  ["account", "Accounts", "/"],
  // Access's `/` redirects to its list of Users.
  ["access", "Users", "/users"],
] as const;

/** The App's hidden User element, which proves its server knows the User. */
function appUser(app: FrameLocator) {
  return app.getByTestId("user");
}

/** Resolves with the first silent sign-in the App's frame starts. */
function silentSignIn(page: Page, origin: string) {
  return page.waitForRequest((request) => {
    const url = new URL(request.url());
    return (
      url.origin === origin &&
      url.pathname === "/auth/login" &&
      url.searchParams.get("prompt") === "none"
    );
  });
}

test.describe("signed out", () => {
  test.use({ user: null });

  test("an App's Own URL signs in at the top level, comes back, and shows the Bridge", async ({
    page,
  }) => {
    const ownUrl = `${urls.worker}/workers/${aliceChen.id}?tab=jobs`;
    await page.goto(ownUrl);

    await expect(page).toHaveURL((url) => url.href.startsWith(stubUrl));
    await page.getByRole("button", { name: user("alice").name }).click();

    await expect(page).toHaveURL(ownUrl);
    const { core, app } = bridged(page);
    await expect(core.locator("header")).toContainText(user("alice").name);
    await expect(
      app.getByRole("heading", { name: aliceChen.name }),
    ).toBeVisible();
    await expect(appUser(app)).toHaveText(user("alice").name);
  });

  test("Access's Own URL signs in at the top level, comes back, and shows the Bridge", async ({
    page,
  }) => {
    const ownUrl = `${urls.access}/users?q=okafor`;
    await page.goto(ownUrl);

    await expect(page).toHaveURL((url) => url.href.startsWith(stubUrl));
    await page.getByRole("button", { name: user("alice").name }).click();

    await expect(page).toHaveURL(ownUrl);
    const { app } = bridged(page);
    await expect(app.getByRole("heading", { name: "Users" })).toBeVisible();
    await expect(appUser(app)).toHaveText(user("alice").name);
  });

  test("an App's 404 page requires sign-in", async ({ page }) => {
    await page.goto(`${urls.worker}/nowhere/at/all`);

    await expect(page).toHaveURL((url) => url.href.startsWith(stubUrl));
    await expect(
      page.getByRole("heading", { name: "Sign in as…" }),
    ).toBeVisible();
  });
});

test("a framed App signs in silently, and the Shell URL is kept", async ({
  page,
}) => {
  const shellUrl = `${urls.shell}/worker/workers/${aliceChen.id}?tab=jobs`;
  const signedIn = silentSignIn(page, urls.worker);
  await page.goto(shellUrl);

  await signedIn;
  await expect(
    appIn(page).getByRole("heading", { name: aliceChen.name }),
  ).toBeVisible();
  await expect(page).toHaveURL(shellUrl);
  await expect(page).toHaveTitle(aliceChen.name);
});

test("framed Access signs in silently, and the Shell URL is kept", async ({
  page,
}) => {
  const shellUrl = `${urls.shell}/access/users?q=okafor#top`;
  const signedIn = silentSignIn(page, urls.access);
  await page.goto(shellUrl);

  await signedIn;
  await expect(appIn(page).getByTestId("user")).toHaveText(user("alice").name);
  await expect(page).toHaveURL(shellUrl);
});

test.describe("a User header the browser forges", () => {
  test("never reaches Access's pages", async ({ page, context }) => {
    // The Shell signs in as alice, who may see Access, and then the stub's
    // session becomes bob's, so Access signs in as bob, who may not.
    await page.goto(`${urls.shell}/home`);
    await expect(
      appIn(page).getByRole("heading", { name: "Home" }),
    ).toBeVisible();
    await signInAtStub(context, "bob");
    const alice = user("alice");
    await context.setExtraHTTPHeaders({
      "X-Poc-User": encodeURIComponent(
        JSON.stringify({
          id: "alice",
          name: alice.name,
          email: alice.email,
          roles: ["administrator"],
        }),
      ),
    });

    await page.goto(`${urls.shell}/access`);

    const app = appIn(page);
    await expect(app.getByTestId("user")).toHaveText(user("bob").name);
    await expect(
      app.getByRole("heading", { name: "Not permitted" }),
    ).toBeVisible();
  });
});

for (const name of ["alice", "bob"] as const) {
  test.describe(`signed in as ${name}`, () => {
    test.use({ user: name });

    // Access is only for Administrators, which bob isn't (roles.spec.ts).
    const shown = apps.filter(
      ([slug]) => slug !== "access" || user(name).roles.length > 0,
    );
    for (const [slug, title, landing] of shown) {
      test(`the ${slug} App knows the User, framed in the Shell`, async ({
        page,
      }) => {
        await page.goto(`${urls.shell}/${slug}`);

        const app = appIn(page);
        await expect(app.getByRole("heading", { name: title })).toBeVisible();
        await expect(appUser(app)).toHaveText(user(name).name);
        await expect(appUser(app)).toBeHidden();
      });

      test(`the ${slug} App knows the User, in a Bridge`, async ({ page }) => {
        await page.goto(`${urls[slug]}/`);

        const { app } = bridged(page);
        await expect(app.getByRole("heading", { name: title })).toBeVisible();
        await expect(appUser(app)).toHaveText(user(name).name);
        await expect(page).toHaveURL(`${urls[slug]}${landing}`);
      });
    }
  });
}
