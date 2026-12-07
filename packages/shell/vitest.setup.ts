import "@testing-library/jest-dom/vitest";
import { dismissToasts } from "@poc/ui/components/sonner";
import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";

afterEach(() => {
  cleanup();
  // Toasts outlive their Toaster, and stack, so the next test's would
  // show them.
  dismissToasts();
});

// jsdom has no pointer capture, which a toast takes when pressed (to swipe).
Element.prototype.setPointerCapture ??= () => {};
Element.prototype.hasPointerCapture ??= () => false;
Element.prototype.releasePointerCapture ??= () => {};

// jsdom has no matchMedia; the shared sidebar uses it to detect mobile.
Object.defineProperty(window, "matchMedia", {
  writable: true,
  value: (query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  }),
});
