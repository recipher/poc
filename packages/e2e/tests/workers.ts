import { expect, type Page } from "@playwright/test";

import { urls } from "../playwright.config";
import { choose, chooseCountry, pickDate } from "./forms";
import { appIn } from "./frames";

/**
 * A Worker from the Worker App's seed (`db/seed.ts`): the first by name, so
 * on the list's first page. Specs that add Workers name them to sort after
 * it, so paging.spec still finds it first.
 */
export const seededWorker = {
  id: "01KKZ3VY00E2TXXXHSRZ4Z4JW5",
  name: "Aigerim Seitkali",
};

/**
 * Adds an Unallocated Worker as `page`'s User, an Administrator, and gives
 * its URL.
 */
export async function addWorker(
  page: Page,
  { name, email, country }: { name: string; email: string; country: string },
) {
  const app = appIn(page);
  await page.goto(`${urls.shell}/worker/workers/new`);
  await app.getByRole("textbox", { name: "Name" }).fill(name);
  await app.getByRole("textbox", { name: "Email" }).fill(email);
  await app.getByRole("textbox", { name: "Role" }).fill("Surveyor");
  await app.getByRole("textbox", { name: "Location" }).fill("Head office");
  await choose(app, "Status", "Active");
  await chooseCountry(app, country);
  await pickDate(app, "Start date", "2026-03-01");
  await app.getByRole("button", { name: "Save" }).click();
  await expect(
    app
      .getByRole("region", { name: "Selected Worker" })
      .getByRole("heading", { name }),
  ).toBeVisible();
  return page.url();
}
