import type { Page } from "@playwright/test";

import { filesUrl, stubUrl } from "../config.ts";
import { pageOf, transfer } from "../counterparty.ts";
import { sendTextFile } from "../send.ts";
import { expect, open, test } from "../test.ts";

// Nudges with no AWS (ADRs 0068, 0117): what Files' server and the scanner
// announce goes to the stub's Bus, whose forwarder step publishes each as an
// id alone on Files' topic (`e2e/nudges.ts`). Nothing replays a Nudge, so
// each page waits until it hears them before anything happens.

/** How long the stand-in scanner and a Nudge may take to show. */
const nudged = { timeout: 20_000 };

/** Marks `page`, once it hears Nudges, to tell later that it never reloaded. */
async function listens(page: Page) {
  await expect(page.locator(":root")).toHaveAttribute(
    "data-nudges",
    "connected",
    nudged,
  );
  await page.evaluate(() => {
    (window as { unreloaded?: boolean }).unreloaded = true;
  });
}
const unreloaded = (page: Page) =>
  page.evaluate(() => (window as { unreloaded?: boolean }).unreloaded);

test("a Transfer arrives, is Collected and is Recalled on the pages open on each side, with no reload", async ({
  browser,
}) => {
  const title = "Hours that turn up";
  const paula = await pageOf(browser, "paula");
  await open(paula, filesUrl);
  await listens(paula);

  const olivia = await pageOf(browser, "olivia");
  await sendTextFile(olivia, { title, contents: "Made up hours" });
  await listens(olivia);
  const happened = olivia.getByRole("region", { name: "What happened" });
  await expect(happened).toContainText("Available", nudged);

  const theirs = transfer(paula, title);
  await expect(theirs).toBeVisible(nudged);
  const saved = paula.waitForEvent("download");
  await theirs.getByRole("button", { name: "Download hours.txt" }).click();
  await saved;
  await expect(
    olivia.getByRole("article").getByText("Collected").first(),
  ).toBeVisible(nudged);

  await olivia.getByRole("button", { name: "Recall" }).click();
  const dialog = olivia.getByRole("dialog");
  await dialog.getByRole("radio", { name: "No longer needed" }).check();
  await dialog.getByRole("button", { name: "Recall Transfer" }).click();
  await expect(theirs).toHaveCount(0, nudged);

  for (const page of [paula, olivia]) expect(await unreloaded(page)).toBe(true);

  // What the Bus was given says nothing of what was sent.
  const accepted = await (
    await olivia.request.get(`${stubUrl}/__test/events`)
  ).text();
  expect(accepted).toContain("Transfer recalled");
  expect(accepted).not.toContain(title);
  expect(accepted).not.toContain("hours.txt");
});
