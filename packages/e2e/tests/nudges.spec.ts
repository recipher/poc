import { randomBytes } from "node:crypto";

import type { FrameLocator, Page } from "@playwright/test";

import { urls } from "../playwright.config";
import { appIn } from "./frames";
import { expect, test } from "./test";

// Nudges end to end, with no AWS (ADR 0016): Account's write publishes its
// Event to the stub, whose forwarder step publishes a Nudge on Account's
// topic on the stub's broker. A page with the list open hears it and
// revalidates, with no reload. Each test searches the list for its own
// Accounts, so it runs beside the others.

/** How long a write may take to show on the other page. */
const nudged = { timeout: 10_000 };

/** A word no seeded or other test's record has. */
function unique(name: string) {
  return `${name} ${randomBytes(4).toString("hex")}`;
}

/** Picks `option` from the Radix Select labelled `label`. */
async function choose(app: FrameLocator, label: string, option: string) {
  await app.getByRole("combobox", { name: label }).click();
  await app.getByRole("option", { name: option, exact: true }).click();
}

/** Saves the form, then waits for the Account's page it goes to. */
async function save(app: FrameLocator, name: string) {
  await app.getByRole("button", { name: "Save" }).click();
  await expect(
    app
      .getByRole("region", { name: "Selected account" })
      .getByRole("heading", { name }),
  ).toBeVisible();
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

/**
 * Opens the Accounts list searched for `query` in a page of its own, and
 * waits until it hears Nudges: nothing replays one sent before.
 */
async function openList(page: Page, query: string) {
  await page.goto(`${urls.shell}/account/?q=${encodeURIComponent(query)}`);
  const app = appIn(page);
  await expect(app.locator(":root")).toHaveAttribute(
    "data-nudges",
    "connected",
    nudged,
  );
  return app.getByRole("region", { name: "Accounts" });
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
    const list = await openList(other, word);
    await expect(list.getByText(`No accounts match ${word}.`)).toBeVisible();
    // A reload would lose this, so the list must update in place.
    const frame = other.frame({ url: /account\.poc\.localhost/ })!;
    await frame.evaluate(() => {
      (window as { unreloaded?: boolean }).unreloaded = true;
    });

    const app = appIn(page);
    await page.goto(`${urls.shell}/account/accounts/new`);
    await fillAccount(app, added);
    await save(app, added);
    await expect(list.getByRole("link", { name: added })).toBeVisible(nudged);

    await app.getByRole("link", { name: "Edit" }).click();
    await app.getByRole("textbox", { name: "Name" }).fill(renamed);
    await save(app, renamed);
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

    expect(
      await frame.evaluate(
        () => (window as { unreloaded?: boolean }).unreloaded,
      ),
    ).toBe(true);
  });
});
