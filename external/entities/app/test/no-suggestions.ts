import { expect } from "vitest";

/**
 * Expects `field` to turn away browsers' and password managers' suggestions,
 * by every means they each heed: Edge's "Saved info" ignores tokens it
 * doesn't know, so it's told `off` plainly.
 */
export function expectNoSuggestions(field: HTMLElement) {
  expect(field).toHaveAttribute("autocomplete", "off");
  expect(field).toHaveAttribute("aria-autocomplete", "none");
  expect(field).toHaveAttribute("data-1p-ignore");
  expect(field).toHaveAttribute("data-lpignore", "true");
  expect(field).toHaveAttribute("data-bwignore");
  expect(field).toHaveAttribute("data-form-type", "other");
}
