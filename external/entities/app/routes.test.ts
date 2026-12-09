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

describe("Entities' routes", () => {
  it.each([
    ["/", ["routes/home.tsx"]],
    [
      "/entities",
      [
        "routes/sections.tsx",
        "routes/legal-entities.tsx",
        "routes/legal-entities-index.tsx",
      ],
    ],
    ["/auth/callback", ["routes/auth.ts"]],
  ])("serve %s", (path, files) => {
    expect(filesAt(path)).toEqual(files);
  });

  it.each(["/milestones", "/schedules", "/settings", "/entities/x/details"])(
    "have no page for %s, which is not found",
    (path) => {
      expect(filesAt(path)).toEqual(["routes/not-found.tsx"]);
    },
  );
});
