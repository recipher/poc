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

/** The Toaster's region, where every toast shows. */
const toasterName = /^Notifications/;

/**
 * The toast showing, once it shows: a success's or a notice's `status`, or an
 * error's `alert`. Asked of the Toaster's region alone, as the page may have other
 * live regions, and once it can be read out, as an open dialog hides it.
 */
export async function findToast(role: "status" | "alert") {
  const region = await screen.findByRole("region", { name: toasterName });
  return within(region).findByRole(role);
}

/** The toast of `role` showing now, or none, as on a page with no Toaster. */
export function queryToast(role: "status" | "alert") {
  const region = screen.queryByRole("region", { name: toasterName });
  return region && within(region).queryByRole(role);
}

/**
 * Waits long enough for a toast to have shown, then checks none has. The Toaster
 * draws a toast a tick after it's asked to.
 */
export async function expectNoToast() {
  await new Promise((resolve) => setTimeout(resolve, 100));
  const toast = queryToast("status") ?? queryToast("alert");
  if (toast) throw new Error(`A toast shows: ${toast.textContent}`);
}
