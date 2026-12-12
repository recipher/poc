import { randomBytes } from "node:crypto";

import type { Page } from "@playwright/test";

import { urls } from "../playwright.config";
import { chooseCountry, pickDate } from "./forms";
import { appIn, apps } from "./frames";
import { expect, test } from "./test";

// A Workforce manager manages their Account's Workers as its Owner can,
// but can't move one to another Account; a Payroll manager sees nothing of
// them (ADR 0062). wendy and paula are Acme Construction's seeded Workforce
// manager and Payroll manager, written to FGA by the Account App's tuple
// outbox as the e2e databases are rebuilt.

/** Acme Construction, whose seeded members are paula and wendy. */
const acmeId = "01KH2DJ200SHCYE5YWRWCEN6CD";
const acmeUrl = `${urls.shell}/account/accounts/${acmeId}`;

/** The sidebar's entries, as their names, in order. */
async function sidebarOf(page: Page) {
  const nav = apps(page);
  await expect(nav.getByRole("link", { name: "Home" })).toBeVisible();
  return nav.getByRole("link").allTextContents();
}

/** The Account's tabs, by name, on its page open in `page`. */
const accountTabs = (page: Page) =>
  appIn(page).getByRole("navigation", { name: "Account" }).getByRole("link");

test.describe("a Workforce manager", () => {
  test.use({ user: "wendy" });

  test("sees Worker, and not Entities", async ({ page }) => {
    await page.goto(`${urls.shell}/home`);

    const sidebar = await sidebarOf(page);
    expect(sidebar).toContain("Worker");
    expect(sidebar).toContain("Account");
    expect(sidebar).not.toContain("Legal Entities");
  });

  test("adds a Worker from the Account's Workers tab, edits it, adds a Note, Archives and restores it, and can't move it", async ({
    page,
  }) => {
    test.slow();
    const tag = randomBytes(4).toString("hex");
    const name = `Wren Managed ${tag}`;
    const app = appIn(page);
    await page.goto(acmeUrl);
    await expect(accountTabs(page).filter({ hasText: "Workers" })).toHaveCount(
      1,
    );

    // Adds one from the Account's Workers tab, offered only her Account.
    await app.getByRole("link", { name: "Add worker" }).click();
    await expect(page).toHaveURL(
      `${urls.shell}/worker/workers/new?account=${acmeId}`,
    );
    const account = app.getByRole("combobox", { name: "Account" });
    await expect(account).toHaveText("Acme Construction");
    await account.click();
    await expect(app.getByRole("option")).toHaveText([
      "Choose an account",
      "Acme Construction",
    ]);
    await page.keyboard.press("Escape");
    await app.getByRole("textbox", { name: "Name" }).fill(name);
    await app.getByRole("textbox", { name: "Email" }).fill(`${tag}@wren.test`);
    await app.getByRole("textbox", { name: "Role" }).fill("Joiner");
    await app.getByRole("textbox", { name: "Location" }).fill("Leeds");
    await app.getByRole("combobox", { name: "Status" }).click();
    await app.getByRole("option", { name: "Active", exact: true }).click();
    await chooseCountry(app, "Portugal");
    await pickDate(app, "Start date", "2026-03-01");
    await app.getByRole("button", { name: "Save" }).click();
    const pane = app.getByRole("region", { name: "Selected worker" });
    await expect(pane.getByRole("heading", { name })).toBeVisible();

    // Edits it, with no way to move it to another Account or Pay group.
    const renamed = `${name} Edited`;
    await pane.getByRole("link", { name: "Edit" }).click();
    await expect(
      app.getByRole("heading", { name: `Edit ${name}` }),
    ).toBeVisible();
    await expect(app.getByLabel("Account")).not.toBeEditable();
    await expect(app.getByLabel("Pay group")).not.toBeEditable();
    await app.getByRole("textbox", { name: "Name" }).fill(renamed);
    await app.getByRole("button", { name: "Save" }).click();
    await expect(pane.getByRole("heading", { name: renamed })).toBeVisible();

    // Adds a Note.
    const note = `Managed by wendy ${tag}`;
    await app.getByRole("textbox", { name: "Add a note" }).fill(note);
    await app.getByRole("button", { name: "Add note" }).click();
    await expect(app.getByText(note)).toBeVisible();

    // Archives and restores it.
    await pane.getByRole("button", { name: "Archive" }).click();
    await app
      .getByRole("dialog")
      .getByRole("button", { name: "Archive" })
      .click();
    await expect(pane.getByRole("button", { name: "Restore" })).toBeVisible();
    await pane.getByRole("button", { name: "Restore" }).click();
    await expect(pane.getByRole("button", { name: "Archive" })).toBeVisible();
  });
});

test.describe("a Payroll manager", () => {
  test.use({ user: "paula" });

  test("sees neither Worker nor the Account's Workers tab", async ({
    page,
  }) => {
    await page.goto(`${urls.shell}/home`);
    expect(await sidebarOf(page)).not.toContain("Worker");

    await page.goto(acmeUrl);
    // The Account opens at its Legal Entities tab.
    await expect(page).toHaveURL(`${acmeUrl}/legal-entities`);
    await expect(accountTabs(page).first()).toBeVisible();
    await expect(accountTabs(page).filter({ hasText: "Workers" })).toHaveCount(
      0,
    );

    const response = await page.goto(`${urls.shell}/worker`);
    expect(response?.status()).toBe(404);
  });
});
