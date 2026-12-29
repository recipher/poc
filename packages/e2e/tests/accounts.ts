import { expect, type FrameLocator, type Page } from "@playwright/test";

import { urls } from "../playwright.config";
import { choose, chooseCountry, pickDate } from "./forms";
import { appIn } from "./frames";

/** Adds an Account as `page`'s User, an Administrator, and gives its URL. */
export async function addAccount(
  page: Page,
  { name, owner, country }: { name: string; owner: string; country: string },
) {
  const app = appIn(page);
  await page.goto(`${urls.shell}/account/accounts/new`);
  await app.getByRole("textbox", { name: "Name" }).fill(name);
  await app.getByRole("textbox", { name: "Owner email" }).fill(owner);
  await choose(app, "Plan", "Team");
  await choose(app, "Status", "Active");
  await chooseCountry(app, country);
  await pickDate(app, "Customer since", "2026-01-15");
  await app.getByRole("spinbutton", { name: "Seats" }).fill("12");
  await app.getByRole("button", { name: "Save" }).click();
  await expect(
    app
      .getByRole("region", { name: "Selected account" })
      .getByRole("heading", { name }),
  ).toBeVisible();
  return page.url();
}

/**
 * Adds `email` as a member with `role` on the Account members tab open in
 * `app`. It turns `role`'s switch on rather than flipping it, as a refused add
 * keeps the roles chosen.
 */
export async function addMember(
  app: FrameLocator,
  email: string,
  role: string,
) {
  await app.getByRole("textbox", { name: "Add an Account member" }).fill(email);
  await app.getByRole("switch", { name: role }).first().check();
  await app.getByRole("button", { name: "Add member" }).click();
}

export const membersIn = (app: FrameLocator) =>
  app.getByRole("list", { name: "Account members" }).getByRole("listitem");
