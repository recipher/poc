import { fireEvent, waitFor, type screen } from "@testing-library/react";
import { expect } from "vitest";

/**
 * Presses the button named `name` within `scope` once it's enabled, as a
 * User would, where a dialog holds it back until something has loaded.
 */
export async function press(
  scope: Pick<typeof screen, "getByRole">,
  name: string | RegExp,
) {
  const button = scope.getByRole("button", { name });
  await waitFor(() => expect(button).toBeEnabled());
  fireEvent.click(button);
}
