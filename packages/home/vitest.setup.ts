import "@testing-library/jest-dom/vitest";
import "@poc/chrome/jsdom";
import { cleanup, configure } from "@testing-library/react";
import { afterEach } from "vitest";
import { asyncUtilTimeout } from "../../vitest.timeouts.ts";

configure({ asyncUtilTimeout });

afterEach(() => {
  cleanup();
});
