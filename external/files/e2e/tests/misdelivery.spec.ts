import { readFile } from "node:fs/promises";

import { filesUrl, otherRecipient, users } from "../config.ts";
import { pageOf, transfer } from "../counterparty.ts";
import { becomes, sendTextFile } from "../send.ts";
import { expect, open, test } from "../test.ts";

test("one that isn't for them is Reported, agreed to be a mistake, and its copies are deleted", async ({
  browser,
}) => {
  // Three people, one after the other: 20 seconds even on a quiet machine.
  test.slow();
  const title = "Whose hours are these";
  const olivia = await pageOf(browser, "olivia");
  const paula = await pageOf(browser, "paula");
  await sendTextFile(olivia, { title, contents: "Made up hours" });
  await becomes(olivia, "Available");

  await open(paula, filesUrl);
  const theirs = transfer(paula, title);
  const saved = paula.waitForEvent("download");
  await theirs.getByRole("button", { name: "Download hours.txt" }).click();
  await saved;
  await theirs.getByRole("button", { name: "This isn’t for us" }).click();
  const report = paula.getByRole("dialog");
  await report.getByLabel("What’s wrong? (optional)").fill("Not our people");
  await report.getByRole("button", { name: "Report it" }).click();
  await expect(theirs).toContainText("Reported as not for you");
  await expect(theirs.getByRole("button", { name: /^Download/ })).toHaveCount(
    0,
  );

  await open(olivia, filesUrl);
  await olivia.getByRole("link", { name: `Answer: ${title}` }).click();
  await expect(olivia.getByRole("article").getByRole("note")).toContainText(
    "Not our people",
  );
  await olivia.getByRole("button", { name: "Answer" }).click();
  const answer = olivia.getByRole("dialog");
  await answer
    .getByRole("radio", { name: "No, it went to the wrong recipient" })
    .check();
  await answer.getByLabel("Note (optional)").fill("Between us");
  await answer.getByRole("button", { name: "Recall Transfer" }).click();
  await expect(answer).toHaveCount(0);
  const copies = olivia.getByRole("region", { name: "Copies to be deleted" });
  await expect(copies).toContainText(users.paula.name);
  await expect(copies).toContainText("Hasn’t answered");

  const page = await paula.reload();
  const served = await page!.text();
  for (const hidden of [title, "Between us", "wrong_recipient", "Not our"]) {
    expect(served).not.toContain(hidden);
  }
  await expect(paula.getByRole("heading", { level: 2 }).first()).toHaveText(
    "Copies to delete",
  );
  await paula
    .getByRole("button", { name: /^I’ve deleted my copies/ })
    .first()
    .click();
  await expect(
    paula.getByText(/You’ve told us you deleted your copies/),
  ).toBeVisible();

  await olivia.reload();
  await expect(copies).toContainText("Says deleted");

  // The evidence, for an Administrator alone.
  const alice = await pageOf(browser, "alice");
  await open(alice, filesUrl);
  await alice
    .getByRole("navigation", { name: "Sections" })
    .getByRole("link", { name: "Misdeliveries" })
    .click();
  const row = alice
    .getByRole("row")
    .filter({ hasText: otherRecipient.name })
    // Other specs mark some of theirs too, whose copies nobody has.
    .filter({ hasText: "All settled" })
    .first();
  await expect(row).toBeVisible();
  await row.getByRole("link", { name: /^Details/ }).click();
  await expect(alice.getByRole("region", { name: "Timeline" })).toContainText(
    `Reported as not for them by ${users.paula.name}`,
  );
  await expect(alice).toHaveTitle("Misdeliveries");
  const timeline = alice.waitForEvent("download");
  await alice.getByRole("link", { name: "Download timeline" }).click();
  const file = await timeline;
  expect(file.suggestedFilename()).toMatch(/^misdelivery-\w{26}\.txt$/);
  const text = await readFile(await file.path(), "utf8");
  for (const known of [title, "hours.txt", "Between us", users.paula.email]) {
    expect(text).toContain(known);
  }

  await open(olivia, alice.url());
  await expect(
    olivia.getByText("You don’t have access to this in Files."),
  ).toBeVisible();
});
