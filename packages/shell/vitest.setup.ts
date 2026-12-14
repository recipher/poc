import "@testing-library/jest-dom/vitest";
import "@poc/chrome/jsdom";
import { dismissToasts } from "@poc/ui/components/sonner";
import { cleanup, configure } from "@testing-library/react";
import { afterEach } from "vitest";
import { asyncUtilTimeout } from "../../vitest.timeouts.ts";

configure({ asyncUtilTimeout });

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
