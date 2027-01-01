import { fireEvent, screen, within } from "@testing-library/dom";

/**
 * Waits for a popup just closed to hand focus back to its trigger, which it
 * does a tick later: landing outside one opened since, it would close it.
 * For between choosing from one list and opening the next.
 */
export const focusHandedBack = () =>
  new Promise((resolve) => setTimeout(resolve));

const calendar = () =>
  screen.getByRole("grid").closest<HTMLElement>("[data-slot=calendar]")!;

export async function pickDate(picker: HTMLElement, iso: string) {
  const [year, month] = iso.split("-").map(Number);
  // A list just closed may not have handed focus back yet.
  await focusHandedBack();
  fireEvent.click(picker);
  await screen.findByRole("grid");
  fireEvent.change(
    within(calendar()).getByRole("combobox", { name: "Choose the Year" }),
    { target: { value: String(year) } },
  );
  fireEvent.change(
    within(calendar()).getByRole("combobox", { name: "Choose the Month" }),
    { target: { value: String(month! - 1) } },
  );
  const day = calendar().querySelector<HTMLButtonElement>(
    `[data-day="${iso}"] button`,
  );
  if (!day || day.disabled)
    throw new Error(`The calendar doesn't offer ${iso}`);
  fireEvent.click(day);
  await focusHandedBack();
}

/**
 * Presses a filter's switch in the panel above a list, such as "Show Archived",
 * and closes the panel.
 */
export async function toggleFilter(name: string) {
  fireEvent.click(screen.getByRole("button", { name: /^Filter/ }));
  const panel = await screen.findByRole("dialog", { name: /^Filter / });
  fireEvent.click(within(panel).getByRole("switch", { name }));
  fireEvent.keyDown(panel, { key: "Escape" });
  await focusHandedBack();
}
