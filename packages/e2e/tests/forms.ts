import { expect, type FrameLocator, type Page } from "@playwright/test";

/**
 * Picks `country` in the Country select of the form in `app`, a Combobox:
 * opens its list, searches for `country` by name, and clicks it. Opening is
 * retried, since a click that lands before the page hydrates does nothing.
 */
export async function chooseCountry(app: FrameLocator | Page, country: string) {
  const select = app.getByRole("combobox", { name: "Country" });
  const search = app.getByPlaceholder("Search by name or code");
  await expect(async () => {
    await select.click();
    await expect(search).toBeVisible({ timeout: 1000 });
  }).toPass();
  await search.fill(country);
  await app.getByRole("option", { name: country, exact: true }).click();
  await expect(select).toHaveText(country);
}

/**
 * Picks `iso` (`YYYY-MM-DD`) in the date picker labelled `label` in `app`:
 * opens its calendar, chooses the year and month from its lists, and clicks
 * the day. Opening is retried, since a click that lands before the page
 * hydrates does nothing.
 */
export async function pickDate(
  app: FrameLocator | Page,
  label: string,
  iso: string,
) {
  const [year, month] = iso.split("-").map(Number);
  const calendar = app.locator("[data-slot=calendar]");
  await expect(async () => {
    await app.getByRole("button", { name: label, exact: true }).click();
    await expect(calendar).toBeVisible({ timeout: 1000 });
  }).toPass();
  await calendar
    .getByRole("combobox", { name: "Choose the Year" })
    .selectOption(String(year));
  await calendar
    .getByRole("combobox", { name: "Choose the Month" })
    .selectOption(String(month! - 1));
  await calendar.locator(`[data-day="${iso}"] button`).click();
  await expect(calendar).toBeHidden();
}
