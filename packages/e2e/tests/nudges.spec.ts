import { randomBytes } from "node:crypto";

import type { Frame, FrameLocator, Locator, Page } from "@playwright/test";

import { isolatedWorkerUrl, urls } from "../playwright.config";
import { choose, chooseCountry, pickDate } from "./forms";
import { appIn } from "./frames";
import { expect, test } from "./test";
import { within } from "./timeouts.ts";

// Nudges end to end, with no AWS (ADR 0016): an owning App's write (Account's or
// Worker's) publishes its Event to the stub, whose forwarder step publishes
// a Nudge on the owning App's topic on the stub's broker. A page with the list or
// the record open hears it and revalidates, with no reload. Each test uses
// its own records, so it runs beside the others.

/** Where an App is: a frame under the Shell, or the page itself in Isolation. */
type AppScope = FrameLocator | Page;

/** How long a write may take to show on the other page. */
const nudged = within(10_000);

const accountApp = /account\.poc\.localhost/;
const workerApp = /worker\.poc\.localhost/;

/** A word no seeded or other test's record has. */
function unique(name: string) {
  return `${name} ${randomBytes(4).toString("hex")}`;
}

/** Saves the form, then waits for the record's page it goes to. */
async function save(app: AppScope, name: string, region = "Selected account") {
  await app.getByRole("button", { name: "Save" }).click();
  await expect(
    app.getByRole("region", { name: region }).getByRole("heading", { name }),
  ).toBeVisible();
}

/** Renames the record open in `app` through its Edit form. */
async function rename(app: AppScope, name: string, region?: string) {
  await app.getByRole("link", { name: "Edit" }).click();
  await app.getByRole("textbox", { name: "Name" }).fill(name);
  await save(app, name, region);
}

/** Fills in an Account's form with `name` and the rest. */
async function fillAccount(app: AppScope, name: string) {
  await app.getByRole("textbox", { name: "Name" }).fill(name);
  await app
    .getByRole("textbox", { name: "Owner email" })
    .fill("nina.nudge@example.com");
  await choose(app, "Plan", "Team");
  await choose(app, "Status", "Active");
  await chooseCountry(app, "Portugal");
  await pickDate(app, "Customer since", "2026-01-15");
  await app.getByRole("spinbutton", { name: "Seats" }).fill("12");
}

/** Fills in a Worker's form with `name` and the rest, and no Account. */
async function fillWorker(app: AppScope, name: string) {
  await app.getByRole("textbox", { name: "Name" }).fill(name);
  await app.getByRole("textbox", { name: "Role" }).fill("Site supervisor");
  await app.getByRole("textbox", { name: "Location" }).fill("Porto");
  await choose(app, "Status", "Active");
  await chooseCountry(app, "Portugal");
  await app
    .getByRole("textbox", { name: "Email" })
    .fill(`${name.replaceAll(" ", ".").toLowerCase()}@example.com`);
  await pickDate(app, "Start date", "2026-02-01");
}

/**
 * Opens `path` under the Shell in a page of its own, and waits until it
 * hears Nudges: nothing replays one sent before. Marks the window of the
 * App at `origin`, so `unreloaded` can tell it updated in place. With
 * `isolated`, opens `path` on the Isolated Worker instead, with no Shell.
 */
async function openHearing(
  page: Page,
  path: string,
  origin: RegExp,
  { isolated = false } = {},
) {
  await page.goto(`${isolated ? isolatedWorkerUrl : urls.shell}${path}`);
  const app: AppScope = isolated ? page : appIn(page);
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

  test("confirm a save with a toast in Worker's frame, but not on another page it nudges", async ({
    page,
    context,
  }) => {
    const word = unique("Toastworth");
    const added = `${word} Una`;

    const listPage = await context.newPage();
    const listed = await openHearing(
      listPage,
      `/worker/?q=${encodeURIComponent(word)}`,
      workerApp,
    );
    const list = listed.app.getByRole("region", { name: "Workers" });

    const app = appIn(page);
    await page.goto(`${urls.shell}/worker/workers/new`);
    await fillWorker(app, added);
    await save(app, added, "Selected worker");

    await expect(app.getByRole("status")).toHaveText(`Saved ${added}`);
    await expect(page.getByRole("status")).toHaveCount(0);
    await expect(list.getByRole("link", { name: added })).toBeVisible(nudged);
    await expect(listed.app.getByRole("status")).toHaveCount(0);
  });
});

// Receivers' Nudges: Worker's, Account's and Home's subscribers apply each
// Event to their Copy, then nudge their own App's pages.

const homeApp = /home\.poc\.localhost/;

/**
 * Home's card for the figure `label`, whose text holds the figure and the
 * total it's out of.
 */
function figure(app: AppScope, label: string) {
  return app.getByRole("link", { name: new RegExp(label) });
}

/**
 * Runs `write`, then waits for `card` to change from what it showed. Other
 * tests add and Archive records alongside, so it checks that the figure
 * moved, not by how much.
 */
async function changes(card: Locator, write: () => Promise<void>) {
  const before = (await card.textContent()) ?? "";
  await write();
  await expect(card).not.toHaveText(before, nudged);
}

/** Archives the record open in `app`'s `region`, through its dialog. */
async function archive(app: AppScope, region: string) {
  const pane = app.getByRole("region", { name: region });
  await pane.getByRole("button", { name: "Archive" }).click();
  await app
    .getByRole("dialog")
    .getByRole("button", { name: "Archive" })
    .click();
  await expect(pane.getByRole("button", { name: "Restore" })).toBeVisible();
}

/** Restores the Archived record open in `app`'s `region`. */
async function restore(app: AppScope, region: string) {
  const pane = app.getByRole("region", { name: region });
  await pane.getByRole("button", { name: "Restore" }).click();
  await expect(pane.getByRole("button", { name: "Archive" })).toBeVisible();
}

/**
 * Runs `journey`, from a record of its own, again if a figure didn't change:
 * other tests' records count in it too, and one added just as this one is
 * Archived leaves it as it was.
 */
async function despiteOthers(journey: () => Promise<void>) {
  test.slow();
  await expect(journey).toPass(within(75_000));
}

test.describe("Home's figures", () => {
  test("follow Workers added, Archived and restored in another page, without a reload", async ({
    page,
    context,
  }) => {
    const other = await context.newPage();
    const opened = await openHearing(other, "/home", homeApp);
    const card = figure(opened.app, "Active workers");

    const app = appIn(page);
    await despiteOthers(async () => {
      const name = unique("Nudgeworth Tres");
      await changes(card, async () => {
        await page.goto(`${urls.shell}/worker/workers/new`);
        await fillWorker(app, name);
        await save(app, name, "Selected worker");
      });
      await changes(card, () => archive(app, "Selected worker"));
      await changes(card, () => restore(app, "Selected worker"));
    });

    expect(await unreloaded(opened.frame)).toBe(true);
  });

  test("follow Accounts added, Archived and restored in another page, without a reload", async ({
    page,
    context,
  }) => {
    const other = await context.newPage();
    const opened = await openHearing(other, "/home", homeApp);
    const card = figure(opened.app, "Open accounts");

    const app = appIn(page);
    await despiteOthers(async () => {
      const name = unique("Nudgeworth Epsilon");
      await changes(card, async () => {
        await page.goto(`${urls.shell}/account/accounts/new`);
        await fillAccount(app, name);
        await save(app, name);
      });
      await changes(card, () => archive(app, "Selected account"));
      await changes(card, () => restore(app, "Selected account"));
    });

    expect(await unreloaded(opened.frame)).toBe(true);
  });
});

/**
 * Opens the new-Worker form, reloading until its Account combobox offers
 * `account`, which comes only once Worker's Copy has it.
 */
async function newWorkerOffering(page: Page, account: string) {
  const app = appIn(page);
  const combobox = app.getByRole("combobox", { name: "Account" });
  const option = app.getByRole("option", { name: account, exact: true });
  await expect(async () => {
    await page.goto(`${urls.shell}/worker/workers/new`);
    await combobox.click();
    await expect(option).toBeVisible({ timeout: 1000 });
  }).toPass(nudged);
  return option;
}

/** The Account in the summary line of a Worker's page's header. */
function accountOf(app: AppScope) {
  return app
    .getByRole("region", { name: "Selected worker" })
    .locator('header a[href*="/accounts/"]');
}

test.describe("a Worker's page", () => {
  test("shows its Account's new name, renamed in another page, without a reload", async ({
    page,
    context,
  }) => {
    const account = unique("Nudgeworth Zeta");
    const renamed = unique("Nudgeworth Eta");
    const worker = unique("Nudgeworth Quattro");

    const app = appIn(page);
    await page.goto(`${urls.shell}/account/accounts/new`);
    await fillAccount(app, account);
    await save(app, account);
    const accountPath = pathOf(page);

    await (await newWorkerOffering(page, account)).click();
    await fillWorker(app, worker);
    await save(app, worker, "Selected worker");

    const other = await context.newPage();
    const opened = await openHearing(other, pathOf(page), workerApp);
    await expect(accountOf(opened.app)).toHaveText(account);

    await page.goto(`${urls.shell}${accountPath}`);
    await rename(app, renamed);
    await expect(accountOf(opened.app)).toHaveText(renamed, nudged);

    expect(await unreloaded(opened.frame)).toBe(true);
  });
});

/** The Workers list on an Account's Workers tab. */
function workersTab(app: AppScope) {
  return app.getByRole("list", { name: "Workers" });
}

test.describe("an Account's Workers tab", () => {
  test("follows its Workers added, changed, Archived and restored in another page, without a reload", async ({
    page,
    context,
  }) => {
    const account = unique("Nudgeworth Theta");
    const worker = unique("Nudgeworth Cinque");
    const renamed = unique("Nudgeworth Sei");

    const app = appIn(page);
    await page.goto(`${urls.shell}/account/accounts/new`);
    await fillAccount(app, account);
    await save(app, account);

    const other = await context.newPage();
    // The Workers tab is at the Account's own address.
    const opened = await openHearing(other, pathOf(page), accountApp);
    await expect(
      opened.app.getByText("No workers for this account."),
    ).toBeVisible();
    const tab = workersTab(opened.app);

    await (await newWorkerOffering(page, account)).click();
    await fillWorker(app, worker);
    await save(app, worker, "Selected worker");
    await expect(tab.getByRole("link", { name: worker })).toBeVisible(nudged);

    await rename(app, renamed, "Selected worker");
    await expect(tab.getByRole("link", { name: renamed })).toBeVisible(nudged);

    await app.getByRole("link", { name: "Edit" }).click();
    await choose(app, "Status", "On leave");
    await save(app, renamed, "Selected worker");
    await expect(tab.getByRole("link", { name: renamed })).toContainText(
      "On leave",
      nudged,
    );

    await archive(app, "Selected worker");
    await expect(
      opened.app.getByText("No workers for this account."),
    ).toBeVisible(nudged);

    await restore(app, "Selected worker");
    await expect(tab.getByRole("link", { name: renamed })).toBeVisible(nudged);

    expect(await unreloaded(opened.frame)).toBe(true);
  });
});

test.describe("an Isolated Worker", () => {
  test("shows a change to a Worker made in it in another page, on its Workers list, without a reload", async ({
    page,
    context,
  }) => {
    const word = unique("Nudgeworth");
    const added = `${word} Solo`;
    const renamed = `${word} Mono`;

    const other = await context.newPage();
    const listed = await openHearing(
      other,
      `/?q=${encodeURIComponent(word)}`,
      workerApp,
      { isolated: true },
    );
    const list = listed.app.getByRole("region", { name: "Workers" });
    await expect(list.getByText(`No workers match ${word}.`)).toBeVisible();

    await page.goto(`${isolatedWorkerUrl}/workers/new`);
    await fillWorker(page, added);
    await save(page, added, "Selected worker");
    await expect(list.getByRole("link", { name: added })).toBeVisible(nudged);

    await rename(page, renamed, "Selected worker");
    await expect(list.getByRole("link", { name: renamed })).toBeVisible(nudged);
    await expect(list.getByRole("link", { name: added })).toHaveCount(0);

    expect(await unreloaded(listed.frame)).toBe(true);
  });
});

// An edit page renders inside its list's layout, whose `useNudges` hears
// every Nudge of its kind, so a change to the record revalidates the form.
// What the User has typed stays as typed, and the last write still wins.
test.describe("an edit form", () => {
  test("keeps an Account's unsaved input when another page changes that Account, and still saves", async ({
    page,
    context,
  }) => {
    const word = unique("Nudgeworth");
    const added = `${word} Epsilon`;
    const renamed = `${word} Zeta`;
    const typed = `${word} Eta`;

    const app = appIn(page);
    await page.goto(`${urls.shell}/account/accounts/new`);
    await fillAccount(app, added);
    await save(app, added);

    const other = await context.newPage();
    const opened = await openHearing(other, `${pathOf(page)}/edit`, accountApp);
    const form = opened.app;
    await form.getByRole("textbox", { name: "Name" }).fill(typed);
    await form
      .getByRole("textbox", { name: "Owner email" })
      .fill("ollie.overwrite@example.com");
    await choose(form, "Plan", "Enterprise");
    await form.getByRole("spinbutton", { name: "Seats" }).fill("99");

    await rename(app, renamed);
    await expect(
      form.getByRole("heading", { name: `Edit ${renamed}` }),
    ).toBeVisible(nudged);

    await expect(form.getByRole("textbox", { name: "Name" })).toHaveValue(
      typed,
    );
    await expect(
      form.getByRole("textbox", { name: "Owner email" }),
    ).toHaveValue("ollie.overwrite@example.com");
    await expect(form.getByRole("combobox", { name: "Plan" })).toHaveText(
      "Enterprise",
    );
    await expect(form.getByRole("spinbutton", { name: "Seats" })).toHaveValue(
      "99",
    );
    expect(await unreloaded(opened.frame)).toBe(true);

    await save(form, typed);
    const pane = form.getByRole("region", { name: "Selected account" });
    await expect(pane.getByText("ollie.overwrite@example.com")).toBeVisible();
    await expect(pane.getByText("Enterprise")).toBeVisible();
  });

  test("keeps a Worker's unsaved input when another page changes that Worker, and still saves", async ({
    page,
    context,
  }) => {
    const word = unique("Nudgeworth");
    const added = `${word} Tres`;
    const renamed = `${word} Quattro`;
    const typed = `${word} Cinco`;

    const app = appIn(page);
    await page.goto(`${urls.shell}/worker/workers/new`);
    await fillWorker(app, added);
    await save(app, added, "Selected worker");

    const other = await context.newPage();
    const opened = await openHearing(other, `${pathOf(page)}/edit`, workerApp);
    const form = opened.app;
    await form.getByRole("textbox", { name: "Name" }).fill(typed);
    await form.getByRole("textbox", { name: "Role" }).fill("Night foreman");
    await choose(form, "Status", "On leave");
    await form.getByRole("textbox", { name: "Location" }).fill("Braga");

    await rename(app, renamed, "Selected worker");
    await expect(
      form.getByRole("heading", { name: `Edit ${renamed}` }),
    ).toBeVisible(nudged);

    await expect(form.getByRole("textbox", { name: "Name" })).toHaveValue(
      typed,
    );
    await expect(form.getByRole("textbox", { name: "Role" })).toHaveValue(
      "Night foreman",
    );
    await expect(form.getByRole("combobox", { name: "Status" })).toHaveText(
      "On leave",
    );
    await expect(form.getByRole("textbox", { name: "Location" })).toHaveValue(
      "Braga",
    );
    expect(await unreloaded(opened.frame)).toBe(true);

    await save(form, typed, "Selected worker");
    const pane = form.getByRole("region", { name: "Selected worker" });
    await expect(pane.getByText("Night foreman")).toBeVisible();
    await expect(pane.getByText("Braga")).toBeVisible();
  });
});
