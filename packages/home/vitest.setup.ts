import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach, vi } from "vitest";

// Under jsdom, `useNudges` would fetch a token from a relative URL, which
// Node's fetch can't parse, and the client would take that for being
// offline and retry forever with backoff. Route tests are about loaders:
// `@poc/nudge` tests its own hook and client.
vi.mock("@poc/nudge/react-router", () => ({ useNudges: () => {} }));

afterEach(() => {
  cleanup();
});
