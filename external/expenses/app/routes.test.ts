// @vitest-environment node
import { matchRoutes, type RouteObject } from "react-router";
import { describe, expect, it } from "vitest";

import routes from "./routes";

/** The route modules `routes.ts` matches `path` to, outermost first. */
function filesAt(path: string) {
  return (
    matchRoutes(routes as RouteObject[], path)?.map(
      ({ route }) => (route as { file: string }).file,
    ) ?? []
  );
}

describe("Expenses' routes", () => {
  it.each([
    ["/", ["routes/home.tsx"]],
    ["/auth/callback", ["routes/auth.ts"]],
  ])("serve %s", (path, files) => {
    expect(filesAt(path)).toEqual(files);
  });

  it.each(["/workers", "/pay-runs"])(
    "have no page for %s, which is not found",
    (path) => {
      expect(filesAt(path)).toEqual(["routes/not-found.tsx"]);
    },
  );
});
