import { screen, within } from "@testing-library/react";
import { expect } from "vitest";

/** The Toaster's region, where every toast shows. */
const toasterName = /^Notifications/;
const toaster = () => within(screen.getByRole("region", { name: toasterName }));

/**
 * The toast showing, once it shows: a success's or a notice's `status`, or
 * an error's `alert`. Asked of the Toaster's region alone, not the page.
 */
export const findToast = (role: "status" | "alert") =>
  toaster().findByRole(role);

/** The toast of `role` showing now, or none, as on a page with no Toaster. */
export function queryToast(role: "status" | "alert") {
  const region = screen.queryByRole("region", { name: toasterName });
  return region && within(region).queryByRole(role);
}

/**
 * Waits long enough for a toast to have shown, then checks none has. The
 * Toaster draws a toast a tick after it's asked to.
 */
export async function expectNoToast() {
  await new Promise((resolve) => setTimeout(resolve, 100));
  expect(queryToast("status")).not.toBeInTheDocument();
  expect(queryToast("alert")).not.toBeInTheDocument();
}
