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

describe("Files' routes", () => {
  it.each([
    ["/", ["routes/home.tsx"]],
    ["/auth/callback", ["routes/auth.ts"]],
    ["/workers", ["routes/not-found.tsx"]],
  ])("serve %s", (path, files) => {
    expect(filesAt(path)).toEqual(files);
  });
});
