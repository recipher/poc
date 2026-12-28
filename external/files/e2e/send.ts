import type { Page } from "@playwright/test";

import { filesUrl, recipient } from "./config.ts";
import { open } from "./test.ts";

/**
 * Sends Oliver Bennett one text file holding `contents`, as whoever `page` is
 * signed in as, and waits for the Transfer's page.
 */
export async function sendTextFile(
  page: Page,
  { title, contents }: { title: string; contents: string },
) {
  await open(page, `${filesUrl}/transfers/new`);
  await page.getByRole("combobox", { name: "Legal entity" }).click();
  await page.getByRole("option", { name: "Acme Construction Ltd" }).click();
  await page.getByRole("radio", { name: recipient.name }).check();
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
  await page.getByRole("button", { name: `Send to ${recipient.name}` }).click();
  await page.waitForURL(/\/transfers\/[0-9A-Z]{26}$/);
}
