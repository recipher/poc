import { filesUrl, users } from "../config.ts";
import { becomes, sendTextFile } from "../send.ts";
import { expect, open, signIn, test } from "../test.ts";

test.use({ user: "olivia" });

test("an Administrator looks up what someone has downloaded, and they can't", async ({
  page,
  browser,
}) => {
  const title = "Hours someone looks up";
  await sendTextFile(page, { title, contents: "Made up hours" });
  await becomes(page, "Available");
  const saved = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download hours.txt" }).click();
  await saved;

  const context = await browser.newContext({ ignoreHTTPSErrors: true });
  await signIn(context, "alice");
  const theirs = await context.newPage();
  await open(theirs, filesUrl);
  await theirs
    .getByRole("navigation", { name: "Sections" })
    .getByRole("link", { name: "Downloads" })
    .click();
  await theirs.getByLabel("Email").fill(users.olivia.email);
  await theirs.getByRole("button", { name: "Look up" }).click();

  const row = theirs.getByRole("row").filter({ hasText: title });
  await expect(row).toContainText("hours.txt");
  await expect(row).toContainText("Operations team");
  await expect(theirs).toHaveTitle("Downloads");
  // The Shell gives the address to the Assistant and to Trails.
  await expect(theirs).toHaveURL(/\/downloads\?person=[^&]+$/);
  expect(decodeURIComponent(theirs.url())).not.toContain(users.olivia.email);

  await page.goto(theirs.url());
  await expect(
    page.getByText("You don’t have access to this in Files."),
  ).toBeVisible();
  await context.close();
});
