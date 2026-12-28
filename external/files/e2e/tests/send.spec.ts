import { pdf, sample } from "../../app/test/made-up.ts";
import { filesUrl, operationsTeam, recipient } from "../config.ts";
import { expect, open, signIn, test } from "../test.ts";

test.describe("an Operations team member", () => {
  test.use({ user: "olivia" });

  test("sends files, straight to storage, which are then checked", async ({
    page,
    browser,
  }) => {
    await open(page, filesUrl);
    await expect(
      page.getByText("This is a test system. Never send real files."),
    ).toBeVisible();
    await page.getByRole("link", { name: "Send files" }).click();

    await page.getByRole("combobox", { name: "Legal entity" }).click();
    await page.getByRole("option", { name: "Acme Construction Ltd" }).click();
    await page.getByRole("radio", { name: recipient.name }).check();
    await expect(
      page.getByText(`We’ve never sent ${recipient.name} anything before`),
    ).toBeVisible();
    await page.getByRole("button", { name: "Next" }).click();

    await page.getByLabel("Files", { exact: true }).setInputFiles([
      {
        name: "payslip.pdf",
        mimeType: "application/pdf",
        // Large enough to take a moment.
        buffer: Buffer.from(pdf("", "% made up ".repeat(500_000))),
      },
      {
        name: "hours.csv",
        mimeType: "text/csv",
        buffer: Buffer.from("day,hours\n1,8\n"),
      },
    ]);
    for (const [file, kind] of [
      ["payslip.pdf", "Payslip"],
      ["hours.csv", "Other"],
    ]) {
      await page.getByRole("combobox", { name: `What ${file} is` }).click();
      await page.getByRole("option", { name: kind }).click();
    }
    await expect(page.getByText(/^Available until/)).toBeVisible();
    await page.getByLabel("Title").fill("November pay for Oliver");
    await page.getByLabel("Message (optional)").fill("Made up, for a test.");

    await page.getByRole("button", { name: "Next" }).click();
    await expect(
      page.getByRole("region", { name: "1 person can open it" }),
    ).toContainText(recipient.email);

    const upload = page.waitForResponse(
      (response) => response.request().method() === "PUT",
    );
    await page
      .getByRole("button", { name: `Send to ${recipient.name}` })
      .click();
    expect((await upload).status()).toBe(200);

    await expect(page.getByText("We’re checking these files")).toBeVisible();
    await expect(page).toHaveURL(/\/transfers\/[0-9A-Z]{26}$/);
    // The Shell gives the page's title to the Assistant and to Trails.
    await expect(page).toHaveTitle("Transfer");
    await expect(page.getByText("Made up, for a test.")).toBeVisible();
    await expect(page.getByText("payslip.pdf")).toBeVisible();

    // An Administrator in no team sees that it's there, not its message.
    const context = await browser.newContext({ ignoreHTTPSErrors: true });
    await signIn(context, "alice");
    const theirs = await context.newPage();
    await open(theirs, page.url());
    await expect(
      theirs.getByRole("heading", { name: "November pay for Oliver" }),
    ).toBeVisible();
    await expect(
      theirs.getByText(`Only members of ${operationsTeam.name} can read`),
    ).toBeVisible();
    await expect(theirs.getByText("Made up, for a test.")).toHaveCount(0);
    await context.close();
  });

  test("hears which files can't be sent before uploading any", async ({
    page,
  }) => {
    await open(page, `${filesUrl}/transfers/new`);
    await page.getByRole("combobox", { name: "Legal entity" }).click();
    await page.getByRole("option", { name: "Acme Construction Ltd" }).click();
    await page.getByRole("radio", { name: recipient.name }).check();
    await page.getByRole("button", { name: "Next" }).click();
    await expect(page.getByText(/^Remove any passwords first/)).toBeVisible();

    await page.getByLabel("Files", { exact: true }).setInputFiles(
      ["protected.pdf", "protected.xls", "valid.xlsx"].map((name) => ({
        name,
        mimeType: "application/octet-stream",
        buffer: Buffer.from(sample(name)),
      })),
    );

    const row = (name: string) =>
      page
        .getByRole("list", { name: "Files to send" })
        .getByRole("listitem")
        .filter({ hasText: name });
    await expect(row("protected.pdf")).toContainText("It has a password");
    await expect(row("protected.xls")).toContainText("It has a password");
    await expect(row("valid.xlsx")).toContainText("5 KB");
  });
});
