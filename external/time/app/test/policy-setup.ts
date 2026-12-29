import { fireEvent, screen, within } from "@testing-library/react";

import { press } from "./press";
import { chooseOption } from "./select";

/** The page that sets a Policy up, or a setting in it. */
export type Scope = ReturnType<typeof within>;

/** The page that sets a Policy up, once it shows. */
export async function setupPage(): Promise<Scope> {
  await screen.findByRole("heading", { name: /^Set up the/ });
  return within(screen.getByRole("main"));
}

/** The setting named `name` in the page's list. */
export const row = (page: Scope, name: string) =>
  within(
    within(page.getByRole("navigation", { name: "Settings" })).getByRole(
      "listitem",
      { name },
    ),
  );

/** The setting named `name`, "Start from" or "Review", once it's the one chosen. */
export const chosen = async (page: Scope, name: string) =>
  within(await page.findByRole("region", { name }));

/** Leaves the setting shown for the one named `name`, by the list. */
export async function choose(page: Scope, name: string) {
  const item = row(page, name);
  await press(item, /./);
  return chosen(page, name);
}

/** Chooses the setting named `name`, and sets it here. */
export async function setHere(page: Scope, name: string) {
  const setting = await choose(page, name);
  await press(setting, "Set here");
  return setting;
}

/** Chooses the Steps of the Type named `name`. */
export async function chooseSteps(page: Scope, name: string) {
  await press(await choose(page, name), "Steps");
  return chosen(page, `${name}’s Steps`);
}

/** Goes to the review, from the bar. */
export async function review(page: Scope) {
  await press(page, /^Review \d+ changes?$/);
  return chosen(page, "Review");
}

/** Starts from a copy of the Policy named `source`, which sets one setting. */
export async function copyFrom(page: Scope, source: string) {
  const start = await choose(page, "Start from");
  fireEvent.click(start.getByRole("radio", { name: /^A copy/ }));
  await chooseOption(start, "Policy to copy", source);
  await start.findByText(new RegExp(`^Copies 1 setting from ${source}`));
}

/** Types `value` in the number box named `name`. */
export const type = (scope: Scope, name: string | RegExp, value: string) =>
  fireEvent.change(scope.getByRole("spinbutton", { name }), {
    target: { value },
  });
