import { screen } from "@testing-library/react";
import { expect } from "vitest";

/**
 * Waits long enough for a toast to have shown, then checks none has. The
 * Toaster draws a toast a tick after it's asked to.
 */
export async function expectNoToast() {
  await new Promise((resolve) => setTimeout(resolve, 100));
  expect(screen.queryByRole("status")).not.toBeInTheDocument();
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
}
