import "@testing-library/jest-dom/vitest";
import { dismissToasts } from "@poc/ui/components/sonner";
import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";

// jsdom lacks what Radix's Select calls on opening. Some tests run in node.
if (typeof Element !== "undefined") {
  Element.prototype.scrollIntoView ??= () => {};
  Element.prototype.hasPointerCapture ??= () => false;
  Element.prototype.releasePointerCapture ??= () => {};
}

afterEach(() => {
  cleanup();
  // Toasts outlive their Toaster, and the next test's would show them.
  dismissToasts();
});
