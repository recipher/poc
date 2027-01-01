import { filesUrl, users } from "../config.ts";
import { pageOf, transfer } from "../counterparty.ts";
import { becomes, sendTextFile } from "../send.ts";
import { expect, expectToast, open, test } from "../test.ts";

test("an Administrator erases a Transfer, and neither side is left with what it was", async ({
  browser,
}) => {
  const title = "Hours to erase";
  const reason = "They asked us to";
  const olivia = await pageOf(browser, "olivia");
  await sendTextFile(olivia, { title, contents: "Made up hours" });
  await becomes(olivia, "Available");
  await expect(olivia.getByRole("button", { name: "Erase" })).toHaveCount(0);
  const paula = await pageOf(browser, "paula");
  await open(paula, filesUrl);
  await expect(transfer(paula, title)).toBeVisible();

  const alice = await pageOf(browser, "alice");
  await open(alice, olivia.url());
  await alice.getByRole("button", { name: "Erase" }).click();
  const dialog = alice.getByRole("dialog");
  await expect(dialog).toContainText("A report of the breach may need");
  await dialog.getByLabel("Reason").fill(reason);
  await dialog.getByRole("button", { name: "Erase" }).click();
  await expect(dialog).toHaveCount(0);
  await expectToast(alice, "Transfer erased");
  await expect(alice.getByText(`Erased by ${users.alice.name}`)).toBeVisible();

  // The team is told why, and the Counterparty only that it was.
  const staffPage = await olivia.reload();
  await expect(olivia.getByRole("article").getByRole("note")).toContainText(
    reason,
  );
  const theirPage = await paula.reload();
  await expect(
    paula.getByText("This Transfer was Erased").first(),
  ).toBeVisible();
  const served = await theirPage!.text();
  for (const gone of [title, reason, users.alice.name]) {
    expect(served).not.toContain(gone);
  }
  const staffServed = await staffPage!.text();
  for (const gone of [title, "hours.txt"]) {
    expect(staffServed).not.toContain(gone);
  }
});
