import type { Page } from "@playwright/test";

import { eicar } from "../../scanner/answers.ts";
import { sendTextFile } from "../send.ts";
import { expect, test } from "../test.ts";

test.use({ user: "olivia" });

/** Reloads the page until the Transfer has left Checking for `status`. */
const becomes = (page: Page, status: string) =>
  expect(async () => {
    await page.reload();
    await expect(
      page.getByRole("region", { name: "What happened" }).getByText(status),
    ).toBeVisible({ timeout: 1000 });
  }).toPass({ timeout: 20_000 });

test("a Transfer whose files are clean becomes Available", async ({ page }) => {
  await sendTextFile(page, { title: "Hours", contents: "Made up hours" });

  await becomes(page, "Available");
  await expect(page.getByText("We’re checking these files")).toHaveCount(0);
});

test("one with a virus is Refused, and says which file and why", async ({
  page,
}) => {
  await sendTextFile(page, { title: "Not hours", contents: eicar });

  await becomes(page, "Refused");
  const notice = page.getByRole("alert");
  await expect(notice).toContainText("These files weren’t accepted");
  await expect(notice).toContainText("hours.txt: It contains malware.");
});

test("one the scanner never answers about is Refused in the end", async ({
  page,
}) => {
  await sendTextFile(page, {
    title: "Silent hours",
    contents: "Scan: no answer",
  });

  await becomes(page, "Refused");
  await expect(page.getByRole("alert")).toContainText(
    "We couldn’t check this file. Please send it again.",
  );
});
