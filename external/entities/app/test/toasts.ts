import { screen } from "@testing-library/react";
import { expect } from "vitest";

/**
 * Waits long enough for a toast to have shown, then checks none has. The
 * Toaster draws a toast a tick after it's asked to. A drag-and-drop list's
 * live region, which dnd-kit draws as a status, isn't a toast.
 */
export async function expectNoToast() {
  await new Promise((resolve) => setTimeout(resolve, 100));
  const toasts = screen
    .queryAllByRole("status")
    .filter(({ id }) => !id.startsWith("DndLiveRegion"));
  expect(toasts).toEqual([]);
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
}
