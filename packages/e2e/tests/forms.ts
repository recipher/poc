import { expect, type FrameLocator, type Page } from "@playwright/test";

import { open } from "./frames";

/**
 * Picks `option` from the Radix Select labelled `label` in `app`. Opening is
 * retried, since a click that lands before the page hydrates does nothing.
 */
export async function choose(
  app: FrameLocator | Page,
  label: string,
  option: string,
) {
  const item = app.getByRole("option", { name: option, exact: true });
  await open(app.getByRole("combobox", { name: label }), item);
  await item.click();
  await expect(item).toBeHidden();
}

/**
 * Picks `country` in the Country select of the form in `app`, a Combobox:
 * opens its list, searches for `country` by name, and clicks it. Opening is
 * retried, since a click that lands before the page hydrates does nothing.
 */
export async function chooseCountry(app: FrameLocator | Page, country: string) {
  const select = app.getByRole("combobox", { name: "Country" });
  const search = app.getByPlaceholder("Search by name or code");
  await open(select, search);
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
  await open(app.getByRole("button", { name: label, exact: true }), calendar);
  await calendar
    .getByRole("combobox", { name: "Choose the Year" })
    .selectOption(String(year));
  await calendar
    .getByRole("combobox", { name: "Choose the Month" })
    .selectOption(String(month! - 1));
  await calendar.locator(`[data-day="${iso}"] button`).click();
  await expect(calendar).toBeHidden();
}
