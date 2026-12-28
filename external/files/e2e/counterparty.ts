// A Counterparty's side of a spec, beside our own.
import type { Browser, Page } from "@playwright/test";

import { filesUrl, type UserName } from "./config.ts";
import { open, signIn } from "./test.ts";

/** A page of `user`'s own, beside the test's. */
export async function pageOf(browser: Browser, user: UserName): Promise<Page> {
  const context = await browser.newContext({ ignoreHTTPSErrors: true });
  await signIn(context, user);
  return context.newPage();
}

/** Sends us `hours.txt`, as the Counterparty's person `page` is signed in as. */
export async function sendToUs(
  page: Page,
  { title, contents }: { title: string; contents: string },
) {
  await open(page, filesUrl);
  await page.getByRole("link", { name: "Send files" }).click();
  // The page it leaves labels each Transfer's files as the form does its field.
  await page.waitForURL(/\/your-files\/send$/);
  const form = page.getByRole("form", { name: "Send files" });
  await form.getByLabel("Files", { exact: true }).setInputFiles({
    name: "hours.txt",
    mimeType: "text/plain",
    buffer: Buffer.from(contents),
  });
  await page.getByRole("combobox", { name: "What hours.txt is" }).click();
  await page.getByRole("option", { name: "Other" }).click();
  await page.getByLabel("Title").fill(title);
  await page.getByRole("button", { name: "Send", exact: true }).click();
  await page.waitForURL(/\/your-files$/);
}

/** The Transfer `name`, on a Counterparty's page. */
export const transfer = (page: Page, name: string) =>
  page.getByRole("article", { name });
