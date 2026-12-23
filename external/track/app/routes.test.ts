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

describe("Track's routes", () => {
  it.each([
    ["/", ["routes/home.tsx"]],
    [
      "/pay-runs",
      [
        "routes/sections.tsx",
        "routes/pay-runs.tsx",
        "routes/pay-runs-index.tsx",
      ],
    ],
    [
      "/pay-runs/01KH0000000000000000000PR1",
      [
        "routes/sections.tsx",
        "routes/pay-runs.tsx",
        "routes/pay-run.tsx",
        "routes/pay-run-milestones.tsx",
      ],
    ],
    ["/pay-groups", ["routes/sections.tsx", "routes/pay-groups.tsx"]],
    ["/auth/callback", ["routes/auth.ts"]],
  ])("serve %s", (path, files) => {
    expect(filesAt(path)).toEqual(files);
  });

  it.each(["/workers", "/pay-run", "/entities"])(
    "have no page for %s, which is not found",
    (path) => {
      expect(filesAt(path)).toEqual(["routes/not-found.tsx"]);
    },
  );
});
