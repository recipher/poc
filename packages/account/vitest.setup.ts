import "@testing-library/jest-dom/vitest";
import "@poc/chrome/jsdom";
import { dismissToasts } from "@poc/ui/components/sonner";
import { cleanup, configure } from "@testing-library/react";
import { afterEach } from "vitest";
import { asyncUtilTimeout } from "../../vitest.timeouts.ts";

configure({ asyncUtilTimeout });

// jsdom lacks what Radix's Select and cmdk call on opening. Some tests run
// in node.
if (typeof Element !== "undefined") {
  Element.prototype.scrollIntoView ??= () => {};
  Element.prototype.hasPointerCapture ??= () => false;
  Element.prototype.releasePointerCapture ??= () => {};
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
}

afterEach(() => {
  cleanup();
  // Toasts outlive their Toaster, and the next test's would show them.
  dismissToasts();
});
