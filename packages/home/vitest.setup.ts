import "@testing-library/jest-dom/vitest";
import "@poc/chrome/jsdom";
import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";

afterEach(() => {
  cleanup();
});
