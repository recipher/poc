import { filesUrl, operationsTeam, recipient, users } from "../config.ts";
import { pageOf } from "../counterparty.ts";
import { expect, expectToast, open, test } from "../test.ts";

test("a Worker answers what the team asked for, and the team completes it", async ({
  browser,
}) => {
  const title = "Hours we need";
  const olivia = await pageOf(browser, "olivia");
  await open(olivia, filesUrl);
  await olivia.getByRole("link", { name: "Ask for files" }).click();
  await olivia.getByRole("combobox", { name: "Legal Entity" }).click();
  await olivia.getByRole("option", { name: "Acme Construction Ltd" }).click();
  await olivia
    .getByRole("radio", { name: new RegExp(`^${recipient.name}`) })
    .check();
  await olivia.getByRole("checkbox", { name: "Payroll input" }).check();
  await olivia.getByLabel("Title").fill("Hours");
  await olivia.getByRole("button", { name: `Ask ${recipient.name}` }).click();
  await olivia.waitForURL(/\/requests\/[0-9A-Z]{26}$/);
  await expect(olivia).toHaveTitle("File request");
  await expectToast(olivia, "File request sent");

  await olivia.getByRole("link", { name: "Edit" }).click();
  await olivia.waitForURL(/\/edit$/);
  await expect(olivia).toHaveTitle("Edit File request");
  await olivia.getByLabel("Title").fill(title);
  await olivia.getByRole("button", { name: "Save" }).click();
  await olivia.waitForURL(/\/requests\/[0-9A-Z]{26}$/);
  await expectToast(olivia, "File request saved");

  const oliver = await pageOf(browser, "oliver");
  await open(oliver, filesUrl);
  const asked = oliver
    .getByRole("region", { name: "We need from you" })
    .getByRole("article", { name: title });
  await expect(asked).toContainText(`From ${operationsTeam.name}`);
  await expect(oliver.getByText(users.olivia.name)).toHaveCount(0);
  await asked.getByRole("link", { name: "Send these files" }).click();
  await oliver.waitForURL(/\/your-files\/send\?request=/);
  // Its own field, as the page it leaves labels each Transfer's files so too.
  const form = oliver.getByRole("form", { name: "Send files" });
  await form.getByLabel("Files", { exact: true }).setInputFiles({
    name: "hours.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("Made up hours"),
  });
  await expect(
    oliver.getByRole("combobox", { name: "What hours.txt is" }),
  ).toContainText("Payroll input");
  await oliver.getByRole("button", { name: "Send", exact: true }).click();
  await oliver.waitForURL(/\/your-files$/);
  await expect(asked).toContainText("You’ve sent something. We’ll check it.");

  const received = olivia.getByRole("region", { name: "Received" });
  await expect(async () => {
    await olivia.reload();
    await expect(received.getByRole("link", { name: title })).toBeVisible({
      timeout: 1000,
    });
  }).toPass({ timeout: 20_000 });
  await olivia.waitForLoadState("networkidle");
  await olivia.getByRole("button", { name: "Complete" }).click();
  await olivia
    .getByRole("dialog")
    .getByRole("button", { name: "Complete" })
    .click();
  await expect(
    olivia.getByText(`Completed by ${users.olivia.name}`),
  ).toBeVisible();

  await oliver.reload();
  await expect(
    oliver.getByRole("heading", { name: "We need from you" }),
  ).toBeVisible();
  await expect(asked).toHaveCount(0);
});
