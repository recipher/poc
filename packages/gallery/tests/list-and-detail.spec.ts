/** What an inner list shows at each width, and where focus goes as that changes. */
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

const widths = { phone: 390, tablet: 900, desktop: 1280 };

const size = (page: Page, width: keyof typeof widths) =>
  page.setViewportSize({ width: widths[width], height: 800 });

/** The regions on show, by role, so that what's hidden from a reader is left out. */
async function shown(page: Page) {
  const names = ["Countries", "Holidays", "Calendar", "Selected Holiday"];
  const visible: string[] = [];
  for (const name of names) {
    const region = page.getByRole("region", { name, exact: true });
    if ((await region.count()) > 0 && (await region.isVisible()))
      visible.push(name);
  }
  return visible;
}

const rows = (page: Page) =>
  page
    .getByRole("region", { name: "Holidays", exact: true })
    .getByRole("listitem")
    .filter({ hasText: "Good Friday" });

test("an inner list has as many columns as fit", async ({ mount, page }) => {
  await size(page, "desktop");
  await mount("list-and-detail/InnerWithOverview");
  expect(await shown(page)).toEqual(["Countries", "Holidays", "Calendar"]);
  await expect(page.getByRole("group", { name: "View" })).toBeHidden();
  await size(page, "tablet");
  expect(await shown(page)).toEqual(["Countries", "Holidays"]);
  await size(page, "phone");
  expect(await shown(page)).toEqual(["Holidays"]);

  await mount("list-and-detail/InnerRecordOpen");
  const backOut = page.getByRole("link", { name: "Back to Countries" });
  const back = page.getByRole("link", { name: "Back to Holidays" });
  const step = page.getByRole("link", { name: "Next Country" });
  expect(await shown(page)).toEqual(["Selected Holiday"]);
  await expect(back).toBeVisible();
  await expect(backOut).toBeHidden();
  await size(page, "tablet");
  expect(await shown(page)).toEqual(["Holidays", "Selected Holiday"]);
  await expect(back).toBeHidden();
  await expect(backOut).toBeVisible();
  await expect(step).toBeHidden();
  await size(page, "desktop");
  expect(await shown(page)).toEqual([
    "Countries",
    "Holidays",
    "Selected Holiday",
  ]);
  await expect(backOut).toBeHidden();
});

test("the view chosen counts only where both don’t fit", async ({
  mount,
  page,
}) => {
  await size(page, "phone");
  await mount("list-and-detail/InnerWithOverview");
  const calendar = page.getByRole("region", { name: "Calendar" });
  await expect(rows(page)).toBeVisible();
  await page.getByRole("link", { name: "Calendar" }).focus();
  await page.keyboard.press("Enter");
  await expect(calendar).toBeVisible();
  await expect(rows(page)).toBeHidden();
  await expect(page.getByRole("link", { name: "Calendar" })).toBeFocused();

  await size(page, "desktop");
  await expect(calendar).toBeVisible();
  await expect(rows(page)).toBeVisible();
});

test("focus follows an inner record to and from its list on a phone", async ({
  mount,
  page,
}) => {
  await size(page, "phone");
  await mount("list-and-detail/InnerWithOverview");
  await rows(page).getByRole("link").focus();
  await page.keyboard.press("Enter");
  await expect(
    page.getByRole("region", { name: "Selected Holiday" }),
  ).toBeFocused();
  await page.getByRole("link", { name: "Back to Holidays" }).focus();
  await page.keyboard.press("Enter");
  await expect(rows(page).getByRole("link")).toBeFocused();

  await page.getByRole("link", { name: "Back to Countries" }).focus();
  await page.keyboard.press("Enter");
  await expect(
    page.getByRole("link", { name: "United Kingdom" }),
  ).toBeFocused();
});

test("focus goes back to the inner list when the row left is hidden", async ({
  mount,
  page,
}) => {
  await size(page, "phone");
  await mount("list-and-detail/InnerOverviewOnAPhone");
  await page.getByRole("link", { name: "1 January" }).focus();
  await page.keyboard.press("Enter");
  await expect(
    page.getByRole("region", { name: "Selected Holiday" }),
  ).toBeFocused();
  await page.getByRole("link", { name: "Back to Holidays" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("region", { name: "Calendar" })).toBeVisible();
  await expect(
    page.getByRole("region", { name: "Holidays", exact: true }),
  ).toBeFocused();
});

test("with an inner record open, the way back leads to the outer row", async ({
  mount,
  page,
}) => {
  await size(page, "tablet");
  await mount("list-and-detail/InnerRecordOpen");
  await page.getByRole("link", { name: "Back to Countries" }).focus();
  await page.keyboard.press("Enter");
  await expect(
    page.getByRole("link", { name: "United Kingdom" }),
  ).toBeFocused();
});

test("every row of the day pointed at is highlighted", async ({
  mount,
  page,
}) => {
  await size(page, "desktop");
  await mount("list-and-detail/InnerStruckThroughAndHighlighted");
  const lit = page.locator("[data-highlighted]");
  await expect(lit).toHaveText([/Summer Bank Holiday/, /Gala Day/]);
  await page.getByRole("link", { name: "1 January", exact: true }).focus();
  await expect(lit).toHaveText([/New Year/]);
  await rows(page).hover();
  await expect(lit).toHaveText([/Good Friday/]);
});
