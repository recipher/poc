import { randomBytes } from "node:crypto";

import type { Browser, Page } from "@playwright/test";

import { urls } from "../playwright.config";
import type { UserName } from "../stub/config.ts";
import { addAccount, addMember, membersIn } from "./accounts";
import { appIn, apps } from "./frames";
import { expect, signInAtStub, test } from "./test";
import { within } from "./timeouts.ts";

// An Account's Owner adds Account members, each with Account roles, on its
// Members tab (ADR 0062). A member sees the Account, its Notes and its
// members, read-only, by FGA's `can_view`, written from the Account App's
// tuple outbox. Checks are live (ADR 0036), so a removed member loses the
// Account at their next request, once the local OpenFGA's 10 s check cache
// lets go.

/** Acme Construction, whose seeded members are paula and wendy. */
const acmeId = "01KH2DJ200SHCYE5YWRWCEN6CD";

async function pageAs(browser: Browser, user: UserName) {
  const context = await browser.newContext();
  await signInAtStub(context, user);
  return context.newPage();
}

const profileOf = (page: Page) =>
  appIn(page).getByRole("complementary", { name: "Account" });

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
  await expect(
    app.getByRole("link", { name: "Add Account", exact: true }),
  ).toHaveCount(0);

  await page.goto(`${accountUrl}/notes`);
  await expect(app.locator("#notes")).toBeVisible();
  await expect(app.getByRole("textbox", { name: "Add a Note" })).toHaveCount(0);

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
    const accountUrl = await addAccount(page, {
      name,
      owner: "quinn@quillco.test",
      country: "Portugal",
    });

    // quinn, its Owner, adds rhys on its domain, and is refused anyone off it.
    const quinns = await pageAs(browser, "quinn");
    const owners = appIn(quinns);
    await quinns.goto(`${accountUrl}/members`);
    await expect(owners.getByText("No Account members yet")).toBeVisible();
    await addMember(owners, "rhys@elsewhere.test", "Payroll manager");
    await expect(
      owners.getByText("Enter an email on the Owner’s domain, quillco.test"),
    ).toBeVisible();
    await expect(owners.getByText("No Account members yet")).toBeVisible();

    await addMember(owners, "rhys@quillco.test", "Payroll manager");
    await expect(membersIn(owners)).toHaveCount(1);
    await expect(membersIn(owners)).toContainText("rhys@quillco.test");

    // rhys sees the Account, his only one, read-only.
    const rhyss = await pageAs(browser, "rhys");
    await rhyss.goto(`${urls.shell}/account`);
    await expect(
      profileOf(rhyss).getByRole("heading", { level: 2, name }),
    ).toBeVisible();
    await expectReadOnly(rhyss, accountUrl, name, {
      member: "rhys@quillco.test",
      role: "Payroll manager",
    });

    // Archived, he still sees it by its address.
    const pane = appIn(page).getByRole("region", { name: "Selected Account" });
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
    await expect(owners.getByText("No Account members yet")).toBeVisible();

    await expect(async () => {
      const response = await rhyss.goto(accountUrl);
      // The Shell's 404 once he can't view Account at all.
      expect(response?.status()).toBe(404);
    }).toPass(within(30_000));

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
  // Entities, and so Track (ADR 0065), Payroll, and Files (ADR 0111); a
  // Workforce manager none of them (ADR 0062). Entities, Track and Files
  // don't run in this suite: their own e2e shows what paula sees in each.
  test.describe("paula, a Payroll manager", () => {
    test.use({ user: "paula" });

    test("sees Entities, Track, Files and Payroll, and no Worker", async ({
      page,
    }) => {
      await page.goto(`${urls.shell}/home`);

      expect(await sidebarOf(page)).toEqual([
        "Home",
        "Account",
        "Payroll",
        "Files",
        "Legal Entities",
        "Track",
      ]);
    });
  });

  test.describe("wendy, a Workforce manager", () => {
    test.use({ user: "wendy" });

    test("sees neither Entities, Track, Files nor Payroll", async ({
      page,
    }) => {
      await page.goto(`${urls.shell}/home`);

      const sidebar = await sidebarOf(page);
      expect(sidebar).toContain("Account");
      expect(sidebar).not.toContain("Payroll");
      expect(sidebar).not.toContain("Legal Entities");
      expect(sidebar).not.toContain("Track");
      expect(sidebar).not.toContain("Files");
    });
  });
});

async function sidebarOf(page: Page) {
  const nav = apps(page);
  await expect(nav.getByRole("link", { name: "Home" })).toBeVisible();
  return nav.getByRole("link").allTextContents();
}
