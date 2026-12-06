import { randomBytes } from "node:crypto";

import type { Frame, FrameLocator, Page } from "@playwright/test";

import { urls } from "../playwright.config";
import { appIn } from "./frames";
import { expect, test } from "./test";

// Nudges end to end, with no AWS (ADR 0016): an owner's write (Account's or
// Worker's) publishes its Event to the stub, whose forwarder step publishes
// a Nudge on the owner's topic on the stub's broker. A page with the list or
// the record open hears it and revalidates, with no reload. Each test uses
// its own records, so it runs beside the others.

/** How long a write may take to show on the other page. */
const nudged = { timeout: 10_000 };

const accountApp = /account\.poc\.localhost/;
const workerApp = /worker\.poc\.localhost/;

/** A word no seeded or other test's record has. */
function unique(name: string) {
  return `${name} ${randomBytes(4).toString("hex")}`;
}

/** Picks `option` from the Radix Select labelled `label`. */
async function choose(app: FrameLocator, label: string, option: string) {
  await app.getByRole("combobox", { name: label }).click();
  await app.getByRole("option", { name: option, exact: true }).click();
}

/** Saves the form, then waits for the record's page it goes to. */
async function save(
  app: FrameLocator,
  name: string,
  region = "Selected account",
) {
  await app.getByRole("button", { name: "Save" }).click();
  await expect(
    app.getByRole("region", { name: region }).getByRole("heading", { name }),
  ).toBeVisible();
}

/** Renames the record open in `app` through its Edit form. */
async function rename(app: FrameLocator, name: string, region?: string) {
  await app.getByRole("link", { name: "Edit" }).click();
  await app.getByRole("textbox", { name: "Name" }).fill(name);
  await save(app, name, region);
}

/** Fills in an Account's form with `name` and the rest. */
async function fillAccount(app: FrameLocator, name: string) {
  await app.getByRole("textbox", { name: "Name" }).fill(name);
  await app.getByRole("textbox", { name: "Owner" }).fill("Nina Nudge");
  await choose(app, "Plan", "Team");
  await choose(app, "Status", "Active");
  await choose(app, "Country", "Portugal");
  await app.getByLabel("Customer since").fill("2026-01-15");
  await app.getByRole("spinbutton", { name: "Seats" }).fill("12");
}

/** Fills in a Worker's form with `name` and the rest, and no Account. */
async function fillWorker(app: FrameLocator, name: string) {
  await app.getByRole("textbox", { name: "Name" }).fill(name);
  await app.getByRole("textbox", { name: "Role" }).fill("Site supervisor");
  await app.getByRole("textbox", { name: "Location" }).fill("Porto");
  await choose(app, "Status", "Active");
  await choose(app, "Country", "Portugal");
  await app
    .getByRole("textbox", { name: "Email" })
    .fill(`${name.replaceAll(" ", ".").toLowerCase()}@example.com`);
  await app.getByLabel("Start date").fill("2026-02-01");
}

/**
 * Opens `path` under the Shell in a page of its own, and waits until it
 * hears Nudges: nothing replays one sent before. Marks the window of the
 * App at `origin`, so `unreloaded` can tell it updated in place.
 */
async function openHearing(page: Page, path: string, origin: RegExp) {
  await page.goto(`${urls.shell}${path}`);
  const app = appIn(page);
  await expect(app.locator(":root")).toHaveAttribute(
    "data-nudges",
    "connected",
    nudged,
  );
  const frame = page.frame({ url: origin })!;
  await frame.evaluate(() => {
    (window as { unreloaded?: boolean }).unreloaded = true;
  });
  return { app, frame };
}

/** Whether the window `openHearing` marked is still the one open. */
async function unreloaded(frame: Frame) {
  return frame.evaluate(() => (window as { unreloaded?: boolean }).unreloaded);
}

/** The path of the page `page` is on now. */
function pathOf(page: Page) {
  return new URL(page.url()).pathname;
}

test.describe("the Accounts list", () => {
  test("shows Accounts added, changed, Archived and restored in another page, without a reload", async ({
    page,
    context,
  }) => {
    const word = unique("Nudgeworth");
    const added = `${word} Alpha`;
    const renamed = `${word} Beta`;

    const other = await context.newPage();
    const opened = await openHearing(
      other,
      `/account/?q=${encodeURIComponent(word)}`,
      accountApp,
    );
    const list = opened.app.getByRole("region", { name: "Accounts" });
    await expect(list.getByText(`No accounts match ${word}.`)).toBeVisible();

    const app = appIn(page);
    await page.goto(`${urls.shell}/account/accounts/new`);
    await fillAccount(app, added);
    await save(app, added);
    await expect(list.getByRole("link", { name: added })).toBeVisible(nudged);

    await rename(app, renamed);
    await expect(list.getByRole("link", { name: renamed })).toBeVisible(nudged);
    await expect(list.getByRole("link", { name: added })).toHaveCount(0);

    const pane = app.getByRole("region", { name: "Selected account" });
    await pane.getByRole("button", { name: "Archive" }).click();
    await app
      .getByRole("dialog")
      .getByRole("button", { name: "Archive" })
      .click();
    await expect(pane.getByRole("button", { name: "Restore" })).toBeVisible();
    await expect(list.getByRole("link", { name: renamed })).toHaveCount(
      0,
      nudged,
    );

    await pane.getByRole("button", { name: "Restore" }).click();
    await expect(list.getByRole("link", { name: renamed })).toBeVisible(nudged);

    expect(await unreloaded(opened.frame)).toBe(true);
  });
});

test.describe("an Account's page", () => {
  test("shows a change to that Account made in another page, without a reload", async ({
    page,
    context,
  }) => {
    const word = unique("Nudgeworth");
    const added = `${word} Gamma`;
    const renamed = `${word} Delta`;

    const app = appIn(page);
    await page.goto(`${urls.shell}/account/accounts/new`);
    await fillAccount(app, added);
    await save(app, added);

    const other = await context.newPage();
    const opened = await openHearing(other, pathOf(page), accountApp);
    const pane = opened.app.getByRole("region", { name: "Selected account" });
    await expect(pane.getByRole("heading", { name: added })).toBeVisible();

    await rename(app, renamed);
    await expect(pane.getByRole("heading", { name: renamed })).toBeVisible(
      nudged,
    );

    expect(await unreloaded(opened.frame)).toBe(true);
  });
});

test.describe("Worker's own pages", () => {
  test("show a change to a Worker made in another page, on the Workers list and that Worker's page, without a reload", async ({
    page,
    context,
  }) => {
    const word = unique("Nudgeworth");
    const added = `${word} Una`;
    const renamed = `${word} Duo`;

    const listPage = await context.newPage();
    const listed = await openHearing(
      listPage,
      `/worker/?q=${encodeURIComponent(word)}`,
      workerApp,
    );
    const list = listed.app.getByRole("region", { name: "Workers" });
    await expect(list.getByText(`No workers match ${word}.`)).toBeVisible();

    const app = appIn(page);
    await page.goto(`${urls.shell}/worker/workers/new`);
    await fillWorker(app, added);
    await save(app, added, "Selected worker");
    await expect(list.getByRole("link", { name: added })).toBeVisible(nudged);

    const workerPage = await context.newPage();
    const opened = await openHearing(workerPage, pathOf(page), workerApp);
    const pane = opened.app.getByRole("region", { name: "Selected worker" });
    await expect(pane.getByRole("heading", { name: added })).toBeVisible();

    await rename(app, renamed, "Selected worker");
    await expect(list.getByRole("link", { name: renamed })).toBeVisible(nudged);
    await expect(pane.getByRole("heading", { name: renamed })).toBeVisible(
      nudged,
    );

    expect(await unreloaded(listed.frame)).toBe(true);
    expect(await unreloaded(opened.frame)).toBe(true);
  });
});
