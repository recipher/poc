import { readFile } from "node:fs/promises";

import type { Page } from "@playwright/test";

import { filesUrl } from "../config.ts";
import { e2eBucket, localStorageLink } from "../../storage/constants.ts";
import { becomes, sendTextFile } from "../send.ts";
import { expect, test } from "../test.ts";

test.use({ user: "olivia" });

const contents = "Made up hours";

/** Sends `hours.txt`, and waits until it can be downloaded. */
async function sendHours(page: Page, title: string) {
  await sendTextFile(page, { title, contents });
  await becomes(page, "Available");
}

const press = (page: Page) =>
  page.getByRole("button", { name: "Download hours.txt" }).click();

test("a file is saved under its own name, and its Download listed", async ({
  page,
}) => {
  await sendHours(page, "Hours to download");
  await expect(page.getByText("No downloads yet.")).toBeVisible();

  const saved = page.waitForEvent("download");
  await press(page);

  const download = await saved;
  expect(download.suggestedFilename()).toBe("hours.txt");
  expect(await readFile(await download.path(), "utf8")).toBe(contents);
  await expect(
    page.getByText(
      "Your download should have started. If it hasn’t, try again.",
    ),
  ).toBeVisible();
  await expect(page.getByRole("region", { name: "Downloads" })).toContainText(
    "Olivia Marsh downloaded hours.txt",
  );
  // The sender's own doesn't count.
  await expect(page.getByText("Not collected")).toBeVisible();
});

test("storage's error never replaces Files, which says to try again", async ({
  page,
}) => {
  await sendHours(page, "Hours whose link has expired");
  const { endpoint } = localStorageLink(e2eBucket);
  await page.route(`${endpoint}/**`, (route) => {
    const link = new URL(route.request().url());
    link.searchParams.set("X-Amz-Date", "20200101T000000Z");
    return route.continue({ url: link.href });
  });

  const refused = page.waitForResponse((response) =>
    response.url().startsWith(endpoint),
  );
  await press(page);

  expect((await refused).status()).toBe(403);
  await expect(
    page.getByText("The file couldn’t be downloaded. Try again."),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Hours whose link has expired" }),
  ).toBeVisible();
});

test("someone whose Session has ended is told to sign in again", async ({
  page,
  context,
}) => {
  await sendHours(page, "Hours after signing out");
  await context.clearCookies({ domain: new URL(filesUrl).hostname });

  await press(page);

  await expect(
    page.getByText("Your session has ended. Sign in again to download this."),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Hours after signing out" }),
  ).toBeVisible();
});
