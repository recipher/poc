import { randomBytes } from "node:crypto";

import type { FrameLocator, Locator, Page } from "@playwright/test";

import { urls } from "../playwright.config";
import { chooseCountry } from "./forms";
import { appIn } from "./frames";
import { expect, test } from "./test";

// Events end to end, with no AWS: an App's write publishes through its real
// EventBridge publisher to the stub, which hands it to the receiving App's
// real subscriber handler, which updates that App's Copy: Worker's Copy of
// Accounts, or Account's Copy of Workers. Each test uses its own Account and
// Worker, so it runs beside the others.

/** How long an Event may take to reach a Copy. */
const delivery = { timeout: 10_000 };

/** A name no seeded or other test's record has. */
function unique(name: string) {
  return `${name} ${randomBytes(4).toString("hex")}`;
}

/** Picks `option` from the Radix Select labelled `label`. */
async function choose(app: FrameLocator, label: string, option: string) {
  await app.getByRole("combobox", { name: label }).click();
  await app.getByRole("option", { name: option, exact: true }).click();
}

/** Saves the form, then waits for the detail page it goes to. */
async function save(app: FrameLocator, region: string, name: string) {
  await app.getByRole("button", { name: "Save" }).click();
  await expect(
    app.getByRole("region", { name: region }).getByRole("heading", { name }),
  ).toBeVisible();
}

/** Fills in an Account's form with `name` and the rest. */
async function fillAccount(app: FrameLocator, name: string) {
  await app.getByRole("textbox", { name: "Name" }).fill(name);
  await app
    .getByRole("textbox", { name: "Owner email" })
    .fill("eve.ventura@example.com");
  await choose(app, "Plan", "Team");
  await choose(app, "Status", "Active");
  await chooseCountry(app, "Portugal");
  await app.getByLabel("Customer since").fill("2026-01-15");
  await app.getByRole("spinbutton", { name: "Seats" }).fill("12");
}

/**
 * Opens the new-Worker form, reloading until Worker's combobox offers
 * `account`, which comes only once its Event has.
 */
async function newWorkerOffering(page: Page, account: string) {
  const app = appIn(page);
  const combobox = app.getByRole("combobox", { name: "Account" });
  const option = app.getByRole("option", { name: account, exact: true });
  await expect(async () => {
    await page.goto(`${urls.shell}/worker/workers/new`);
    await combobox.click();
    await expect(option).toBeVisible({ timeout: 1000 });
  }).toPass(delivery);
  return option;
}

/** Creates an Account named `name` in Account, returning its page's URL. */
async function addAccount(page: Page, name: string) {
  await page.goto(`${urls.shell}/account/accounts/new`);
  await fillAccount(appIn(page), name);
  await save(appIn(page), "Selected account", name);
  return page.url();
}

/**
 * Creates a Worker named `name` in Worker, for `account` once Worker's Copy
 * has it, returning the Worker's page's URL.
 */
async function addWorker(page: Page, name: string, account: string) {
  const app = appIn(page);
  await (await newWorkerOffering(page, account)).click();
  await app.getByRole("textbox", { name: "Name" }).fill(name);
  await app.getByRole("textbox", { name: "Role" }).fill("Site supervisor");
  await app.getByRole("textbox", { name: "Location" }).fill("Porto");
  await choose(app, "Status", "Active");
  await chooseCountry(app, "Portugal");
  await app
    .getByRole("textbox", { name: "Email" })
    .fill(`${name.replaceAll(" ", ".").toLowerCase()}@example.com`);
  await app.getByLabel("Start date").fill("2026-02-01");
  await save(app, "Selected worker", name);
  return page.url();
}

/** The Account in the summary line of a Worker's page's header. */
function accountOf(app: FrameLocator): Locator {
  return app
    .getByRole("region", { name: "Selected worker" })
    .locator('header a[href*="/accounts/"]');
}

test.describe("an Account's Events", () => {
  test("carry its new name to its Workers' pages in Worker", async ({
    page,
  }) => {
    const app = appIn(page);
    const account = unique("Evergreen Events");
    const renamed = unique("Evergreen Renamed");
    const worker = unique("Ezra Eventide");

    const accountUrl = await addAccount(page, account);
    const workerUrl = await addWorker(page, worker, account);
    await expect(accountOf(app)).toHaveText(account);

    await page.goto(accountUrl);
    await app.getByRole("link", { name: "Edit" }).click();
    await app.getByRole("textbox", { name: "Name" }).fill(renamed);
    await save(app, "Selected account", renamed);

    await expect(async () => {
      await page.goto(workerUrl);
      await expect(accountOf(app)).toHaveText(renamed, { timeout: 1000 });
    }).toPass(delivery);
  });
});

test.describe("a Worker's Events", () => {
  test("bring a new Worker onto their Account's Workers tab in Account", async ({
    page,
  }) => {
    const app = appIn(page);
    const account = unique("Willow Events");
    const worker = unique("Wren Eventide");

    const accountUrl = await addAccount(page, account);
    await addWorker(page, worker, account);

    const row = app
      .getByRole("list", { name: "Workers" })
      .getByRole("link", { name: new RegExp(worker) });
    await expect(async () => {
      await page.goto(accountUrl);
      await app
        .getByRole("navigation", { name: "Account" })
        .getByRole("link", { name: "Workers" })
        .click();
      await expect(row).toBeVisible({ timeout: 1000 });
    }).toPass(delivery);
  });
});
