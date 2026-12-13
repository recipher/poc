import { randomBytes } from "node:crypto";

import type { Browser, FrameLocator, Page } from "@playwright/test";

import { urls } from "../playwright.config";
import type { UserName } from "../stub/config.ts";
import { chooseCountry, pickDate } from "./forms";
import { appIn, apps } from "./frames";
import { expect, signInAtStub, test } from "./test";

// An Account's Owner adds Account members, each with Account roles, on its
// Members tab (ADR 0062). A member sees the Account, its Notes and its
// members, read-only, by FGA's `can_view`, written from the Account App's
// tuple outbox. Checks are live (ADR 0036), so a removed member loses the
// Account at their next request, once the local OpenFGA's 10 s check cache
// lets go.

/** Acme Construction, whose seeded members are paula and wendy. */
const acmeId = "01KH2DJ200SHCYE5YWRWCEN6CD";

/** Picks `option` from the select labelled `label`. */
async function choose(app: FrameLocator, label: string, option: string) {
  await app.getByRole("combobox", { name: label }).click();
  await app.getByRole("option", { name: option, exact: true }).click();
}

/** A new page signed in at the stub as `user`, in a context of its own. */
async function pageAs(browser: Browser, user: UserName) {
  const context = await browser.newContext();
  await signInAtStub(context, user);
  return context.newPage();
}

/**
 * Adds an Account named `name` owned by `owner`, in alice's `page`,
 * returning its Shell URL.
 */
async function addAccount(page: Page, name: string, owner: string) {
  const app = appIn(page);
  await page.goto(`${urls.shell}/account/accounts/new`);
  await app.getByRole("textbox", { name: "Name" }).fill(name);
  await app.getByRole("textbox", { name: "Owner email" }).fill(owner);
  await choose(app, "Plan", "Team");
  await choose(app, "Status", "Active");
  await chooseCountry(app, "Portugal");
  await pickDate(app, "Customer since", "2026-01-15");
  await app.getByRole("spinbutton", { name: "Seats" }).fill("12");
  await app.getByRole("button", { name: "Save" }).click();
  await expect(
    app
      .getByRole("region", { name: "Selected account" })
      .getByRole("heading", { name }),
  ).toBeVisible();
  return page.url();
}

/**
 * Adds `email` as a member with `role` on the Account members tab open in
 * `app`. It turns `role`'s switch on rather than flipping it, as a refused add
 * keeps the roles chosen.
 */
async function addMember(app: FrameLocator, email: string, role: string) {
  await app.getByRole("textbox", { name: "Add an Account member" }).fill(email);
  await app.getByRole("switch", { name: role }).first().check();
  await app.getByRole("button", { name: "Add member" }).click();
}

/** The members listed on the Account members tab open in `app`. */
const membersIn = (app: FrameLocator) =>
  app.getByRole("list", { name: "Account members" }).getByRole("listitem");

/** The profile split's left pane: the only Account the User sees. */
const profileOf = (page: Page) =>
  appIn(page).getByRole("complementary", { name: "Account" });

/**
 * That the Account open in `page` is read-only: no Edit, Archive or Add, no
 * form for a Note, and its members, `member` among them with `role`, with
 * no way to manage them.
 */
async function expectReadOnly(
  page: Page,
  accountUrl: string,
  name: string,
  { member, role }: { member: string; role: string },
) {
  const app = appIn(page);
  const profile = profileOf(page);
  await expect(profile.getByRole("heading", { name })).toBeVisible();
  await expect(profile.getByRole("link", { name: "Edit" })).toHaveCount(0);
  await expect(profile.getByRole("button", { name: "Archive" })).toHaveCount(0);
  await expect(app.getByRole("link", { name: "Add", exact: true })).toHaveCount(
    0,
  );

  await page.goto(`${accountUrl}/notes`);
  await expect(app.locator("#notes")).toBeVisible();
  await expect(app.getByRole("textbox", { name: "Add a note" })).toHaveCount(0);

  await page.goto(`${accountUrl}/members`);
  await expect(membersIn(app).filter({ hasText: member })).toContainText(role);
  await expect(
    app.getByRole("textbox", { name: "Add an Account member" }),
  ).toHaveCount(0);
  await expect(
    app.getByRole("button", { name: `Actions for ${member}` }),
  ).toHaveCount(0);

  // Editing by address goes back to the Account's page.
  await page.goto(`${accountUrl}/edit`);
  await expect(profile.getByRole("heading", { name })).toBeVisible();
  await expect(app.getByRole("heading", { name: `Edit ${name}` })).toHaveCount(
    0,
  );
}

test.describe("an Account member", () => {
  test("is added by the Owner on their domain only, sees the Account read-only, Archived too, and loses it once removed", async ({
    page,
    browser,
  }) => {
    test.slow();
    const name = `Quill ${randomBytes(4).toString("hex")}`;
    const accountUrl = await addAccount(page, name, "quinn@quillco.test");

    // quinn, its Owner, adds rhys on its domain, and is refused anyone off it.
    const quinns = await pageAs(browser, "quinn");
    const owners = appIn(quinns);
    await quinns.goto(`${accountUrl}/members`);
    await expect(owners.getByText("No Account members yet.")).toBeVisible();
    await addMember(owners, "rhys@elsewhere.test", "Payroll manager");
    await expect(
      owners.getByText("Enter an email on the owner’s domain, quillco.test"),
    ).toBeVisible();
    await expect(owners.getByText("No Account members yet.")).toBeVisible();

    await addMember(owners, "rhys@quillco.test", "Payroll manager");
    await expect(membersIn(owners)).toHaveCount(1);
    await expect(membersIn(owners)).toContainText("rhys@quillco.test");

    // rhys sees the Account, his only one, read-only.
    const rhyss = await pageAs(browser, "rhys");
    await rhyss.goto(`${urls.shell}/account`);
    await expect(
      profileOf(rhyss).getByRole("heading", { level: 1, name }),
    ).toBeVisible();
    await expectReadOnly(rhyss, accountUrl, name, {
      member: "rhys@quillco.test",
      role: "Payroll manager",
    });

    // Archived, he still sees it by its address.
    const pane = appIn(page).getByRole("region", { name: "Selected account" });
    await page.goto(accountUrl);
    await pane.getByRole("button", { name: "Archive" }).click();
    await appIn(page)
      .getByRole("dialog")
      .getByRole("button", { name: "Archive" })
      .click();
    await expect(pane.getByRole("button", { name: "Restore" })).toBeVisible();
    await rhyss.goto(accountUrl);
    await expect(profileOf(rhyss).getByText("Archived")).toBeVisible();
    await pane.getByRole("button", { name: "Restore" }).click();
    await expect(pane.getByRole("button", { name: "Archive" })).toBeVisible();

    // quinn removes him, and he loses the Account.
    await quinns.reload();
    await owners
      .getByRole("button", { name: "Actions for rhys@quillco.test" })
      .click();
    await owners.getByRole("menuitem", { name: "Remove" }).click();
    await owners
      .getByRole("dialog")
      .getByRole("button", { name: "Remove" })
      .click();
    await expect(owners.getByText("No Account members yet.")).toBeVisible();

    await expect(async () => {
      const response = await rhyss.goto(accountUrl);
      // The Shell's 404 once he can't view Account at all.
      expect(response?.status()).toBe(404);
    }).toPass({ timeout: 30_000 });

    await quinns.context().close();
    await rhyss.context().close();
  });
});

test.describe("Acme Construction's seeded members", () => {
  for (const [user, role] of [
    ["paula", "Payroll manager"],
    ["wendy", "Workforce manager"],
  ] as const) {
    test.describe(user, () => {
      test.use({ user });

      test(`sees Acme Construction read-only, with its ${role}`, async ({
        page,
      }) => {
        const accountUrl = `${urls.shell}/account/accounts/${acmeId}`;
        await page.goto(`${urls.shell}/account`);
        // A Payroll manager's opens at its Legal Entities tab, with no
        // Workers tab.
        await expect(page).toHaveURL(
          user === "paula" ? `${accountUrl}/legal-entities` : accountUrl,
        );

        await expectReadOnly(page, accountUrl, "Acme Construction", {
          member: user,
          role,
        });
      });
    });
  }

  // A Payroll manager sees Entities, read-only for their Accounts' Legal
  // Entities, and Payroll; a Workforce manager neither (ADR 0062). Entities
  // doesn't run in this suite: its own e2e shows what paula sees in it.
  test.describe("paula, a Payroll manager", () => {
    test.use({ user: "paula" });

    test("sees Entities and Payroll, and no Worker", async ({ page }) => {
      await page.goto(`${urls.shell}/home`);

      expect(await sidebarOf(page)).toEqual([
        "Home",
        "Account",
        "Payroll",
        "Legal Entities",
      ]);
    });
  });

  test.describe("wendy, a Workforce manager", () => {
    test.use({ user: "wendy" });

    test("sees neither Entities nor Payroll", async ({ page }) => {
      await page.goto(`${urls.shell}/home`);

      const sidebar = await sidebarOf(page);
      expect(sidebar).toContain("Account");
      expect(sidebar).not.toContain("Payroll");
      expect(sidebar).not.toContain("Legal Entities");
    });
  });
});

/** The Shell sidebar's entries, as their names, in order. */
async function sidebarOf(page: Page) {
  const nav = apps(page);
  await expect(nav.getByRole("link", { name: "Home" })).toBeVisible();
  return nav.getByRole("link").allTextContents();
}
