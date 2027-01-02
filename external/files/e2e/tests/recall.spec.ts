import type { Page } from "@playwright/test";
import { filesUrl, recipient, users } from "../config.ts";
import { pageOf, sendToUs, transfer } from "../counterparty.ts";
import { becomes, sendTextFile } from "../send.ts";
import { expect, expectToast, open, test } from "../test.ts";

/** Recalls the Transfer `where` shows, for `reason`. */
async function recall(
  page: Page,
  reason: string,
  where = page.locator("main"),
) {
  await where.getByRole("button", { name: "Recall" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("radio", { name: reason }).check();
  await dialog.getByLabel("Note (optional)").fill("Between us");
  await dialog.getByRole("button", { name: "Recall" }).click();
  await expect(dialog).toHaveCount(0);
  await expectToast(page, "Transfer recalled");
}

test("one the team recalls while it's Checking is never seen, and one recalled later loses what it held", async ({
  browser,
}) => {
  const olivia = await pageOf(browser, "olivia");
  const paula = await pageOf(browser, "paula");
  // A page that hears no Nudges still offers what's gone.
  await paula.route("**/nudges/token*", (route) => route.abort());
  const unseen = "Recalled at once";
  // Checking for the scanner's longest, so there's time to recall it.
  await sendTextFile(olivia, { title: unseen, contents: "Scan: no answer" });
  await recall(olivia, "Wrong file");
  await expect(olivia.getByRole("article").getByRole("note")).toContainText(
    "never saw it",
  );

  const seen = "Recalled too late";
  await sendTextFile(olivia, { title: seen, contents: "Made up hours" });
  await becomes(olivia, "Available");
  await open(paula, filesUrl);
  await expect(transfer(paula, seen)).toBeVisible();
  await expect(paula.getByText(unseen)).toHaveCount(0);

  await recall(olivia, "Wrong recipient");
  await expect(olivia.getByRole("article").getByRole("note")).toContainText(
    "Between us",
  );
  await expect(
    olivia.getByText(`Recalled by ${users.olivia.name}`),
  ).toBeVisible();

  // Paula's page still offers it, but the file is no longer to be had.
  await transfer(paula, seen)
    .getByRole("button", { name: "Download hours.txt" })
    .click();
  await expect(transfer(paula, seen)).toContainText(
    "This Transfer is no longer Available.",
  );
  const page = await paula.reload();
  const recalled = paula
    .getByRole("article", { name: "1 other file" })
    .filter({ hasText: "File name hidden" })
    .first();
  await expect(recalled.getByText("Recalled", { exact: true })).toBeVisible();
  const served = await page!.text();
  for (const hidden of [seen, unseen, "Between us", "wrong_recipient"]) {
    expect(served).not.toContain(hidden);
  }
});

test("a Worker recalls what they sent, and the team no longer sees what it was", async ({
  browser,
}) => {
  const title = "Someone's hours";
  const oliver = await pageOf(browser, "oliver");
  await sendToUs(oliver, { title, contents: "Made up hours" });
  const olivia = await pageOf(browser, "olivia");
  const link = olivia.getByRole("link", { name: title });
  await expect(async () => {
    await open(olivia, filesUrl);
    await expect(link).toBeVisible({ timeout: 1000 });
  }).toPass({ timeout: 20_000 });
  await link.click();
  await expect(olivia.getByText("hours.txt")).toBeVisible();

  await recall(oliver, "Wrong file", transfer(oliver, title));
  await expect(transfer(oliver, title).getByRole("note")).toContainText(
    "Between us",
  );

  const page = await olivia.reload();
  await expect(olivia.getByRole("article").getByRole("note")).toContainText(
    `${recipient.name} recalled this Transfer`,
  );
  const served = await page!.text();
  for (const hidden of [title, "hours.txt", "Between us", "wrong_file"]) {
    expect(served).not.toContain(hidden);
  }
});
