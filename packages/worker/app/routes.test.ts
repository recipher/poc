import {
  newWorkerPage,
  workerChangesPage,
  workerPage,
} from "@poc/chrome/record-pages";
import { matchRoutes, type RouteObject } from "react-router";
import { describe, expect, it } from "vitest";

import routes from "./routes";

/** A route as `routes.ts` declares it: React Router's, with its file. */
type FileRoute = RouteObject & { file: string };

/** The route file that answers `to`, the deepest that matches. */
function routeFor(to: string) {
  return matchRoutes(routes as FileRoute[], to.split("?")[0]!)?.at(-1)?.route
    .file;
}

// The other Apps link to these pages through `@poc/chrome/record-pages`
// (ADR 0095): moving one of them means changing its line there.
describe("Worker's record pages, as the other Apps link them", () => {
  it.each([
    [workerPage("W1"), "routes/worker-notes.tsx"],
    [workerChangesPage("W1"), "routes/worker-changes.tsx"],
    [newWorkerPage({ account: "A1" }), "routes/worker-new.tsx"],
  ])("%o is served by %s", (page, file) => {
    expect(page.app).toBe("worker");
    expect(routeFor(page.to)).toBe(file);
  });
});
