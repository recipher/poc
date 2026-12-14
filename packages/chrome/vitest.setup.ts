import "@testing-library/jest-dom/vitest";
import "./src/jsdom";
import { cleanup, configure } from "@testing-library/react";
import { afterEach } from "vitest";
import { asyncUtilTimeout } from "../../vitest.timeouts.ts";

configure({ asyncUtilTimeout });

afterEach(() => {
  cleanup();
});

// jsdom has no ResizeObserver; Radix positions tooltips with it.
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};
