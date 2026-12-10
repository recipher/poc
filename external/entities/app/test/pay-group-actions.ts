import { fireEvent, screen, within } from "@testing-library/react";

/**
 * Opens the Pay group `name`'s actions menu, on its `row`, returning the
 * menu.
 */
export async function openPayGroupActions(row: HTMLElement, name: string) {
  fireEvent.keyDown(
    within(row).getByRole("button", { name: `Actions for ${name}` }),
    { key: "Enter" },
  );
  return screen.findByRole("menu");
}
