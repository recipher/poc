import { fireEvent, screen, within } from "@testing-library/react";

import { openFilters } from "./list";
import { chooseOption } from "./select";

/** Chooses what the Carry-overs view shows, in its Filter panel. */
export const show = async (choice: RegExp) =>
  chooseOption(await openFilters(), "Show", choice);

/** Each choice of what the Carry-overs view shows, with its count. */
export async function shows() {
  const control = (await openFilters()).getByRole("combobox", { name: "Show" });
  fireEvent.keyDown(control, { key: "Enter" });
  const list = await screen.findByRole("listbox");
  const choices = within(list)
    .getAllByRole("option")
    .map(({ textContent }) => textContent);
  fireEvent.keyDown(list, { key: "Escape" });
  return choices;
}
