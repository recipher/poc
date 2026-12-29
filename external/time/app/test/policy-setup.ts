import { fireEvent, screen, within } from "@testing-library/react";

import { press } from "./press";
import { chooseOption } from "./select";

export type Scope = ReturnType<typeof within>;

export async function setupPage(): Promise<Scope> {
  await screen.findByRole("heading", { name: /^Set up the/ });
  return within(screen.getByRole("main"));
}

export const row = (page: Scope, name: string) =>
  within(
    within(page.getByRole("navigation", { name: "Settings" })).getByRole(
      "listitem",
      { name },
    ),
  );

export const chosen = async (page: Scope, name: string) =>
  within(await page.findByRole("region", { name }));

export async function choose(page: Scope, name: string) {
  const item = row(page, name);
  await press(item, /./);
  return chosen(page, name);
}

export async function setHere(page: Scope, name: string) {
  const setting = await choose(page, name);
  await press(setting, "Set here");
  return setting;
}

export async function chooseSteps(page: Scope, name: string) {
  await press(await choose(page, name), "Steps");
  return chosen(page, `${name}’s Steps`);
}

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

export const type = (scope: Scope, name: string | RegExp, value: string) =>
  fireEvent.change(scope.getByRole("spinbutton", { name }), {
    target: { value },
  });
