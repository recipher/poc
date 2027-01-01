import { screen, waitFor } from "@testing-library/react";
import { expect } from "vitest";

/** What a toast is read out as: the page has other live regions. */
const toasts = (role: "status" | "alert") =>
  screen
    .queryAllByRole(role)
    .filter((element) => element.closest("[data-sonner-toast]"));

/** The toast of a save that worked. */
export const findToast = () =>
  waitFor(() => {
    const [toast] = toasts("status");
    if (!toast) throw new Error("No toast of a save that worked");
    return toast;
  });

export const expectNoSavedToast = () => expect(toasts("status")).toEqual([]);

/**
 * Waits long enough for a toast to have shown, then checks none has. The
 * Toaster draws a toast a tick after it's asked to.
 */
export async function expectNoToast() {
  await new Promise((resolve) => setTimeout(resolve, 100));
  expectNoSavedToast();
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
}
