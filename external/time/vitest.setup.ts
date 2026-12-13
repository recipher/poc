import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach, vi } from "vitest";

// A page's Nudges come from the stage's Realtime, which no test has: each
// test asks which Nudges a page listens for instead.
vi.mock("@poc/nudge/react-router", () => ({ useNudges: vi.fn() }));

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
});
