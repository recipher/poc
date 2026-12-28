import { filesUrl, recipient } from "../config.ts";
import { pageOf, sendToUs } from "../counterparty.ts";
import { expect, open, test } from "../test.ts";

test("the team finds what a Worker sent by searching and filtering, then sends them something from their page", async ({
  browser,
}) => {
  const title = "Hours to find";
  const oliver = await pageOf(browser, "oliver");
  await sendToUs(oliver, { title, contents: "Made up hours" });

  // To do has it once it's checked.
  const olivia = await pageOf(browser, "olivia");
  await expect(async () => {
    await open(olivia, filesUrl);
    await expect(
      olivia
        .getByRole("region", { name: /^New files/ })
        .getByRole("link", { name: title }),
    ).toBeVisible({ timeout: 1000 });
  }).toPass({ timeout: 20_000 });

  await olivia
    .getByRole("navigation", { name: "Sections" })
    .getByRole("link", { name: "Everything" })
    .click();
  const addresses: string[] = [];
  olivia.on("request", (request) => addresses.push(request.url()));
  await olivia.getByRole("searchbox").fill("to find");
  const table = olivia.getByRole("table", { name: "Everything" });
  await expect(table.getByRole("row")).toHaveCount(2);
  await expect(olivia).toHaveURL(`${filesUrl}/everything`);

  await olivia.getByRole("button", { name: "Filter by type" }).click();
  await olivia.getByRole("checkbox", { name: "Received" }).check();
  await expect(olivia).toHaveURL(`${filesUrl}/everything?type=received`);
  await olivia.keyboard.press("Escape");
  await expect(table.getByRole("link", { name: title })).toBeVisible();
  await table.getByRole("link", { name: recipient.name }).click();

  await expect(
    olivia.getByRole("heading", { name: recipient.name }),
  ).toBeVisible();
  await expect(olivia).toHaveTitle("Counterparty");
  await expect(
    olivia
      .getByRole("table", { name: "Everything exchanged" })
      .getByRole("link", { name: title }),
  ).toBeVisible();
  expect(addresses.filter((url) => /find/.test(url))).toEqual([]);

  await olivia.getByRole("link", { name: "Send files" }).click();
  await expect(
    olivia.getByRole("radio", { name: new RegExp(`^${recipient.name}`) }),
  ).toBeChecked();
});
