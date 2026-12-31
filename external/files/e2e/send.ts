import type { Page } from "@playwright/test";

import { filesUrl, otherRecipient } from "./config.ts";
import { expect, open } from "./test.ts";

/**
 * Sends one text file holding `contents`, to Acme Construction unless `to`
 * says another, as whoever `page` is signed in as, and waits for the Transfer's page.
 */
export async function sendTextFile(
  page: Page,
  {
    title,
    contents,
    to = { ...otherRecipient, legalEntity: "Acme Construction Ltd" },
  }: {
    title: string;
    contents: string;
    to?: { name: string; legalEntity: string };
  },
) {
  await open(page, `${filesUrl}/transfers/new`);
  await page.getByRole("combobox", { name: "Legal Entity" }).click();
  await page.getByRole("option", { name: to.legalEntity }).click();
  // A Worker's choice names their Account too, but after their own name.
  await page.getByRole("radio", { name: new RegExp(`^${to.name}`) }).check();
  await page.getByRole("button", { name: "Next" }).click();
  await page.getByLabel("Files", { exact: true }).setInputFiles({
    name: "hours.txt",
    mimeType: "text/plain",
    buffer: Buffer.from(contents),
  });
  await page.getByRole("combobox", { name: "What hours.txt is" }).click();
  await page.getByRole("option", { name: "Other" }).click();
  await page.getByLabel("Title").fill(title);
  await page.getByRole("button", { name: "Next" }).click();
  await page.getByRole("button", { name: `Send to ${to.name}` }).click();
  await page.waitForURL(/\/transfers\/[0-9A-Z]{26}$/);
}

/** Reloads the page until the Transfer has left Checking for `status`. */
export const becomes = (page: Page, status: string) =>
  expect(async () => {
    await page.reload();
    await expect(
      page.getByRole("region", { name: "What happened" }).getByText(status),
    ).toBeVisible({ timeout: 1000 });
  }).toPass({ timeout: 20_000 });
