import "@testing-library/jest-dom/vitest";
import { dismissToasts } from "@poc/ui/components/sonner";
import { cleanup, configure } from "@testing-library/react";
import { afterEach } from "vitest";

import "./vitest.console.ts";

// jsdom lacks what Radix's Select and cmdk call on opening.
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

// A page's `findBy…` waits on loaders and actions against Postgres, which
// take longer than Testing Library's 1 s while CI runs the test files side
// by side: give them 8 s, so a slow run waits rather than fails. The
// platform's copy, which this can't import, is in the poc repo's
// vitest.timeouts.ts: keep the two the same.
configure({ asyncUtilTimeout: 8000 });

afterEach(() => {
  cleanup();
  // Toasts outlive their Toaster, and the next test's would show them.
  dismissToasts();
});
