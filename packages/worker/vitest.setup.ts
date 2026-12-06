import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach, vi } from "vitest";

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

// Under jsdom, `useNudges` would fetch a token from a relative URL, which
// Node's fetch can't parse, and the client would take that for being
// offline and retry forever with backoff. Route tests are about loaders and
// forms: `@poc/nudge` tests its own hook and client.
vi.mock("@poc/nudge/react-router", () => ({ useNudges: () => {} }));

afterEach(() => {
  cleanup();
});
