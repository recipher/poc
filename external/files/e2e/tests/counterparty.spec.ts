import type { Browser, Page } from "@playwright/test";
import { readFile } from "node:fs/promises";

import {
  filesUrl,
  operationsTeam,
  recipient,
  type UserName,
  users,
} from "../config.ts";
import { eicar } from "../../scanner/answers.ts";
import { becomes, sendTextFile } from "../send.ts";
import { expect, open, signIn, test } from "../test.ts";

const contents = "Made up hours";

/** A page of `user`'s own, beside the test's. */
async function pageOf(browser: Browser, user: UserName): Promise<Page> {
  const context = await browser.newContext({ ignoreHTTPSErrors: true });
  await signIn(context, user);
  return context.newPage();
}

/** Sends us `hours.txt`, as the Counterparty's person `page` is signed in as. */
async function sendToUs(
  page: Page,
  { title, contents }: { title: string; contents: string },
) {
  await open(page, filesUrl);
  await page.getByRole("link", { name: "Send files" }).click();
  await page.getByLabel("Files", { exact: true }).setInputFiles({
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

const transfer = (page: Page, name: string) =>
  page.getByRole("article", { name });

/** Reloads a Counterparty's page until the Transfer `title` says `status`. */
const says = (page: Page, title: string, status: string) =>
  expect(async () => {
    await page.reload();
    await expect(
      transfer(page, title).getByText(status, { exact: true }),
    ).toBeVisible({ timeout: 1000 });
  }).toPass({ timeout: 20_000 });

/** Downloads `hours.txt` from `where`, and checks what was saved. */
async function downloads(page: Page, where = page.locator("main")) {
  const saved = page.waitForEvent("download");
  await where.getByRole("button", { name: "Download hours.txt" }).click();
  const download = await saved;
  expect(download.suggestedFilename()).toBe("hours.txt");
  expect(await readFile(await download.path(), "utf8")).toBe(contents);
}

test("an Account's Payroll manager downloads what the team sent, and the team sees it Collected", async ({
  browser,
}) => {
  const title = "Hours for Acme";
  const olivia = await pageOf(browser, "olivia");
  const paula = await pageOf(browser, "paula");
  await sendTextFile(olivia, { title, contents });
  await open(paula, filesUrl);
  await expect(transfer(paula, title)).toHaveCount(0);

  await becomes(olivia, "Available");
  await open(paula, filesUrl);
  await expect(paula).toHaveURL(`${filesUrl}/your-files`);
  await expect(paula).toHaveTitle("Your files");
  await expect(transfer(paula, title)).toContainText(
    `From ${operationsTeam.name}`,
  );
  await expect(paula.getByText(users.olivia.name)).toHaveCount(0);
  await downloads(paula, transfer(paula, title));
  await expect(transfer(paula, title)).toContainText(
    "Paula Grant downloaded hours.txt",
  );

  await olivia.reload();
  await expect(olivia.getByRole("region", { name: "Downloads" })).toContainText(
    "Paula Grant downloaded hours.txt",
  );
  await expect(olivia.getByText("Collected", { exact: true })).toBeVisible();
});

test("a Worker sends us files, which the team downloads, and their Account never sees", async ({
  browser,
}) => {
  const title = "Hours from Oliver";
  const oliver = await pageOf(browser, "oliver");
  await sendToUs(oliver, { title, contents });
  await expect(transfer(oliver, title)).toContainText(
    "We’re checking these files",
  );
  await says(oliver, title, "Available");

  const olivia = await pageOf(browser, "olivia");
  await open(olivia, filesUrl);
  await olivia.getByRole("link", { name: title }).click();
  await expect(olivia.getByText(`by ${recipient.name}`).first()).toBeVisible();
  await downloads(olivia);

  await says(oliver, title, "Collected");
  await expect(oliver.getByText(users.olivia.name)).toHaveCount(0);

  const paula = await pageOf(browser, "paula");
  await open(paula, filesUrl);
  await expect(paula.getByRole("heading", { name: "For you" })).toBeVisible();
  await expect(paula.getByText(title)).toHaveCount(0);
  await paula.goto(olivia.url());
  await expect(paula.getByRole("heading", { level: 1 })).toContainText(
    "Not found",
  );
});

test("a Worker is told why what they sent was Refused, and the team sees that it was", async ({
  browser,
}) => {
  const title = "Not hours, from Oliver";
  const oliver = await pageOf(browser, "oliver");
  await sendToUs(oliver, { title, contents: eicar });

  await says(oliver, title, "Refused");
  await expect(transfer(oliver, title).getByRole("alert")).toContainText(
    "hours.txt: It contains malware.",
  );

  const olivia = await pageOf(browser, "olivia");
  await open(olivia, filesUrl);
  await olivia.getByRole("link", { name: title }).click();
  await expect(olivia.getByRole("alert")).toContainText(
    `Ask ${recipient.name} to send them all again`,
  );
});
