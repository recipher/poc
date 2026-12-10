import { expect, type FrameLocator, type Page } from "@playwright/test";

/**
 * Picks `country` in the Country select of the form in `app`, by typing its
 * name on the closed select, as a keyboard user can. Opening the list would
 * load all 249 flags, each its own module under Vite's dev server: they
 * take every connection the browser allows the App's host, and the form's
 * Save then waits behind them for seconds. Retried, since keys that land
 * before the page hydrates do nothing. Give a one-word name: a space typed
 * once the select's typeahead has lapsed opens the list.
 */
export async function chooseCountry(app: FrameLocator | Page, country: string) {
  const select = app.getByRole("combobox", { name: "Country" });
  await expect(async () => {
    await select.focus();
    await select.pressSequentially(country);
    await expect(select).toHaveText(country, { timeout: 1000 });
  }).toPass();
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
