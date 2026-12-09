import { urls } from "../playwright.config";
import { appIn, apps, open } from "./frames";
import { expect, test, user } from "./test";

// Impersonation (ADR 0015), which only an Administrator, as FGA says, may
// start (ADR 0036): alice is the `e2e` store's one Administrator, and priya,
// the Owner of the seeded Accounts Acme Construction and Granite & Co, the
// one User listed.

const alice = user("alice");
const priya = user("priya");

/** One of the two seeded Accounts priya owns (Account’s seed). */
const acme = {
  id: "01KH2DJ200SHCYE5YWRWCEN6CD",
  name: "Acme Construction",
};

test.describe("an Administrator", () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test("Impersonates an Account Owner, sees only what they see, and switches back", async ({
    page,
  }) => {
    await page.goto(`${urls.shell}/home`);
    const header = page.locator("header");
    const nav = apps(page);
    await expect(nav.getByRole("link", { name: "Access" })).toBeVisible();

    const menu = page.getByRole("menu");
    await open(header.getByRole("button", { name: alice.name }), menu);
    await menu.getByRole("menuitem", { name: "Sign in as…" }).click();
    const dialog = page.getByRole("dialog", { name: "Sign in as…" });
    await dialog.getByRole("button", { name: priya.name }).click();

    // On the Shell's `/`, as priya, with alice beside her.
    await expect(
      header.getByRole("button", {
        name: `${alice.name} signed in as ${priya.name}`,
        exact: true,
      }),
    ).toBeVisible();
    await expect(nav.getByRole("link", { name: "Account" })).toBeVisible();
    await expect(nav.getByRole("link", { name: "Access" })).toHaveCount(0);
    await expect(nav.getByRole("link", { name: "Service" })).toHaveCount(0);

    // Her two Accounts, and no others, in Account’s list (ADR 0035).
    await page.goto(`${urls.shell}/account`);
    const accounts = appIn(page)
      .getByRole("region", { name: "Accounts" })
      .getByRole("list");
    await expect(accounts.getByRole("link")).toHaveCount(2);
    await expect(accounts.getByRole("link").nth(0)).toContainText(acme.name);
    await expect(accounts.getByRole("link").nth(1)).toContainText(
      "Granite & Co",
    );

    // Her Account, framed, as priya.
    await page.goto(`${urls.shell}/account/accounts/${acme.id}`);
    await expect(
      appIn(page)
        .getByRole("region", { name: "Selected account" })
        .getByRole("heading", { name: acme.name }),
    ).toBeVisible();

    // Not Access, which only an Administrator sees.
    const response = await page.goto(`${urls.shell}/access`);
    expect(response?.status()).toBe(404);

    await page.goto(`${urls.shell}/home`);
    await open(
      header.getByRole("button", {
        name: `${alice.name} signed in as ${priya.name}`,
        exact: true,
      }),
      menu,
    );
    await menu
      .getByRole("menuitem", { name: `Switch back to ${alice.name}` })
      .click();

    await expect(
      header.getByRole("button", { name: alice.name, exact: true }),
    ).toBeVisible();
    await expect(nav.getByRole("link", { name: "Access" })).toBeVisible();
  });
});

test.describe("a User who isn't an Administrator", () => {
  test.use({ user: "bob", viewport: { width: 1280, height: 800 } });

  test("isn't offered Sign in as…", async ({ page }) => {
    await page.goto(`${urls.shell}/home`);
    const menu = page.getByRole("menu");

    await open(
      page.locator("header").getByRole("button", { name: user("bob").name }),
      menu,
    );

    await expect(
      menu.getByRole("menuitem", { name: "Sign out" }),
    ).toBeVisible();
    await expect(
      menu.getByRole("menuitem", { name: "Sign in as…" }),
    ).toHaveCount(0);
  });
});
