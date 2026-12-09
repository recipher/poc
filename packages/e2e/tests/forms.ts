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
