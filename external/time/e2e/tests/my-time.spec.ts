import { timeUrl } from "../config.ts";
import { expect, test } from "../test.ts";

// sanne's My time on the suite's fixed today (`TIME_TODAY`), from the
// seeded Copies: she's Acme's in the Netherlands, on the Default Policy's
// Leave year.

test.use({ user: "sanne" });

test("shows the Leave year today falls in, with today and Holidays marked", async ({
  page,
}) => {
  await page.goto(`${timeUrl}/my-time`);

  await expect(
    page.getByText("Leave year 1 Jan 2026 – 31 Dec 2026"),
  ).toBeVisible();
  await expect(
    page.getByLabel("Monday 15 June 2026: Working day, today"),
  ).toHaveAttribute("aria-current", "date");
  await expect(
    page.getByLabel("Friday 25 December 2026: Christmas Day (Holiday)"),
  ).toBeVisible();

  await page.getByRole("link", { name: "Next Leave year" }).click();
  await expect(page).toHaveURL(`${timeUrl}/my-time/2027`);
  await expect(
    page.getByText("Leave year 1 Jan 2027 – 31 Dec 2027"),
  ).toBeVisible();
});
