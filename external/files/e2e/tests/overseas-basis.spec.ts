import {
  filesUrl,
  operationsTeam,
  overseasProvider,
  refusedProvider,
} from "../config.ts";
import { becomes, sendTextFile } from "../send.ts";
import { expect, open, signIn, test } from "../test.ts";

test.use({ user: "olivia" });

test("a Payroll provider abroad downloads what it's sent while its Overseas basis is in force", async ({
  page,
  browser,
}) => {
  const title = "Hours for Liffey";
  await sendTextFile(page, {
    title,
    contents: "Made up hours",
    to: overseasProvider,
  });
  await becomes(page, "Available");

  const context = await browser.newContext({ ignoreHTTPSErrors: true });
  await signIn(context, "pat");
  const theirs = await context.newPage();
  await open(theirs, filesUrl);
  const transfer = theirs.getByRole("article", { name: title });
  await expect(transfer).toContainText(`From ${operationsTeam.name}`);
  const saved = theirs.waitForEvent("download");
  await transfer.getByRole("button", { name: "Download hours.txt" }).click();
  expect((await saved).suggestedFilename()).toBe("hours.txt");
  await context.close();
});

test("a Payroll provider abroad with none can't be sent to", async ({
  page,
}) => {
  await open(page, `${filesUrl}/transfers/new`);
  await page.getByRole("combobox", { name: "Legal Entity" }).click();
  await page.getByRole("option", { name: refusedProvider.legalEntity }).click();
  await page
    .getByRole("radio", { name: new RegExp(`^${refusedProvider.name}`) })
    .check();

  await expect(page.getByRole("alert")).toContainText(
    "An Administrator can record one.",
  );
  await page.getByRole("button", { name: "Next" }).click();
  await expect(
    page.getByRole("radiogroup", { name: "Who to" }),
  ).toHaveAccessibleDescription("Choose someone you can send to");
});
