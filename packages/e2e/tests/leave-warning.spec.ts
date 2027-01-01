import type { Page } from "@playwright/test";

import { expect, test } from "./test";

import { urls } from "../playwright.config";
import { appIn, apps } from "./frames";

// The stand-in Time's page (`stub/unsaved.ts`) warns the Shell while its note
// has anything in it. The note is only in memory, so it's still there after
// Cancel only if the frame was kept.

const typed = "Half a thought";

const note = (page: Page) => appIn(page).getByRole("textbox", { name: "Note" });
const dialog = (page: Page) =>
  page.getByRole("dialog", { name: "Leave this page?" });
const answer = (page: Page, name: "Cancel" | "Leave") =>
  dialog(page).getByRole("button", { name }).click();
const follow = (page: Page, app: string) =>
  apps(page).getByRole("link", { name: app, exact: true }).click();

/**
 * Types `value` in the note, and waits for the Shell to hear whether there's
 * something to lose: a test's Back can overtake the App's message.
 */
async function write(page: Page, value: string) {
  await page.evaluate((active) => {
    const heard = window as { heard?: Promise<void> };
    heard.heard = new Promise((resolve) => {
      window.addEventListener("message", ({ data }) => {
        if (data?.type === "poc:leave-warning" && data.active === active) {
          resolve();
        }
      });
    });
  }, value !== "");
  await note(page).fill(value);
  await page.evaluate(() => (window as { heard?: Promise<void> }).heard);
}

async function showsHome(page: Page) {
  await expect(page).toHaveURL(`${urls.shell}/home`);
  await expect(
    appIn(page).getByRole("heading", { name: "Home" }),
  ).toBeVisible();
  await expect(page).toHaveTitle("Home");
}

/** Opens the page from Home, so that Back goes to another App. */
async function openFromHome(page: Page) {
  await page.goto(`${urls.shell}/home`);
  await showsHome(page);
  await follow(page, "Time");
  await expect(page).toHaveTitle("Unsaved note");
}

const ways: {
  way: string;
  leave: (page: Page) => Promise<unknown>;
  arrives: (page: Page) => Promise<void>;
}[] = [
  {
    way: "another App in the navigation",
    leave: (page) => follow(page, "Home"),
    arrives: showsHome,
  },
  {
    way: "the App already showing",
    leave: (page) => follow(page, "Time"),
    // Reset, so its note is gone.
    arrives: (page) => expect(note(page)).toHaveValue(""),
  },
  {
    way: "the browser's Back",
    // Not `goBack`, which waits for a navigation that's stopped.
    leave: (page) => page.evaluate(() => window.history.back()),
    arrives: showsHome,
  },
];

test.describe("leaving an App for", () => {
  for (const { way, leave, arrives } of ways) {
    test(`${way} asks first with something to lose, and stays or leaves`, async ({
      page,
    }) => {
      await openFromHome(page);
      await write(page, typed);

      await leave(page);
      await expect(dialog(page)).toContainText("Your note will be lost.");
      await answer(page, "Cancel");
      await expect(dialog(page)).toBeHidden();
      await expect(note(page)).toHaveValue(typed);
      await expect(page).toHaveURL(`${urls.shell}/time`);

      await leave(page);
      await answer(page, "Leave");
      await arrives(page);
      await expect(dialog(page)).toBeHidden();
    });

    test(`${way} doesn't ask once there's nothing to lose`, async ({
      page,
    }) => {
      await openFromHome(page);
      await write(page, typed);
      await leave(page);
      await answer(page, "Cancel");
      await write(page, "");

      await leave(page);
      await arrives(page);
      await expect(dialog(page)).toBeHidden();
    });
  }

  test("another uses the Shell's words where the App gives none", async ({
    page,
  }) => {
    await openFromHome(page);
    await write(page, typed);
    await appIn(page).getByLabel("Say what would be lost").uncheck();
    await follow(page, "Home");

    await expect(dialog(page)).toContainText(
      "Changes you made may not be saved.",
    );
  });

  test("another never asks in an App that sends no warning", async ({
    page,
  }) => {
    // Home, as an App on an older `@poc/frame`, never says it has any.
    await openFromHome(page);
    await page.goBack();
    await showsHome(page);
    await follow(page, "Worker");

    await expect(
      appIn(page).getByRole("heading", { level: 1, name: "Worker" }),
    ).toBeVisible();
    await expect(dialog(page)).toBeHidden();
  });
});
