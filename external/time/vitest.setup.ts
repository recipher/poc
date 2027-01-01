import { dismissToasts } from "@poc/ui/components/sonner";
import "@testing-library/jest-dom/vitest";
import { cleanup, configure } from "@testing-library/react";
import { afterEach, vi } from "vitest";

import "./vitest.console.ts";

// A page's Nudges come from the stage's Realtime, which no test has: each
// test asks which Nudges a page listens for instead.
vi.mock("@poc/nudge/react-router", () => ({ useNudges: vi.fn() }));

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
