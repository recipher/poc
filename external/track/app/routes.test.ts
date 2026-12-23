// @vitest-environment node
import {
  payRunPage,
  scheduledPayRunPage,
  trackPayGroupPage,
} from "@poc/chrome/record-pages";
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
    [
      "/pay-groups",
      [
        "routes/sections.tsx",
        "routes/pay-groups.tsx",
        "routes/pay-groups-index.tsx",
      ],
    ],
    [
      "/pay-groups/01KH0000000000000000000PG1",
      ["routes/sections.tsx", "routes/pay-groups.tsx", "routes/pay-group.tsx"],
    ],
    ["/auth/callback", ["routes/auth.ts"]],
    ["/nudges/token", ["routes/nudge-token.ts"]],
    ["/tools", ["routes/tools.ts"]],
    ["/tools/find_pay_runs", ["routes/tool.ts"]],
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

// The other Apps link to these pages through `@poc/chrome/record-pages`
// (ADR 0095): moving one of them means changing its line there.
describe("Track's record pages, as the other Apps link them", () => {
  it.each([
    [payRunPage("01KH0000000000000000000PR1"), "routes/pay-run-milestones.tsx"],
    [trackPayGroupPage("01KH0000000000000000000PG1"), "routes/pay-group.tsx"],
    [
      scheduledPayRunPage("01KH0000000000000000000SC1"),
      "routes/scheduled-pay-run.tsx",
    ],
  ])("%o is served by %s", (page, file) => {
    expect(page.app).toBe("track");
    expect(filesAt(page.to).at(-1)).toBe(file);
  });
});
