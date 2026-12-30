// @vitest-environment node
import { matchRoutes, type RouteObject } from "react-router";
import { describe, expect, it } from "vitest";

import routes from "./routes";

function filesAt(path: string) {
  return (
    matchRoutes(routes as RouteObject[], path)?.map(
      ({ route }) => (route as { file: string }).file,
    ) ?? []
  );
}

describe("Time's routes", () => {
  it.each([
    ["/", ["routes/home.tsx"]],
    ["/my-time-off", ["routes/sections.tsx", "routes/my-time.tsx"]],
    ["/my-time-off/2026", ["routes/sections.tsx", "routes/my-time.tsx"]],
    ["/my-timesheet", ["routes/sections.tsx", "routes/my-timesheet.tsx"]],
    [
      "/team",
      ["routes/sections.tsx", "routes/team.tsx", "routes/team-index.tsx"],
    ],
    [
      "/team/x",
      [
        "routes/sections.tsx",
        "routes/team.tsx",
        "routes/team-worker.tsx",
        "routes/team-worker-time-off.tsx",
      ],
    ],
    [
      "/team/x/2026",
      [
        "routes/sections.tsx",
        "routes/team.tsx",
        "routes/team-worker.tsx",
        "routes/team-worker-time-off.tsx",
      ],
    ],
    [
      "/team/x/time-off",
      [
        "routes/sections.tsx",
        "routes/team.tsx",
        "routes/team-worker.tsx",
        "routes/team-worker-time-off.tsx",
      ],
    ],
    [
      "/team/x/timesheet",
      [
        "routes/sections.tsx",
        "routes/team.tsx",
        "routes/team-worker.tsx",
        "routes/team-worker-timesheet.tsx",
      ],
    ],
    [
      "/team/x/time-off/2026",
      [
        "routes/sections.tsx",
        "routes/team.tsx",
        "routes/team-worker.tsx",
        "routes/team-worker-time-off.tsx",
      ],
    ],
    [
      "/approvals",
      [
        "routes/sections.tsx",
        "routes/approvals.tsx",
        "routes/approvals-index.tsx",
      ],
    ],
    [
      "/approvals/x",
      [
        "routes/sections.tsx",
        "routes/approvals.tsx",
        "routes/approvals-account.tsx",
      ],
    ],
    [
      "/policies",
      [
        "routes/sections.tsx",
        "routes/policies-list.tsx",
        "routes/policies-index.tsx",
      ],
    ],
    [
      "/policies/default",
      [
        "routes/sections.tsx",
        "routes/policies-list.tsx",
        "routes/policies-default.tsx",
      ],
    ],
    [
      "/policies/NL",
      ["routes/sections.tsx", "routes/policies-list.tsx", "routes/policy.tsx"],
    ],
    [
      "/policies/NL/x",
      ["routes/sections.tsx", "routes/policies-list.tsx", "routes/policy.tsx"],
    ],
    ["/policies/set-up/PH", ["routes/sections.tsx", "routes/policy-setup.tsx"]],
    [
      "/policies/set-up/PH/x",
      ["routes/sections.tsx", "routes/policy-setup.tsx"],
    ],
    [
      "/policies/set-up/US/regions/US-CA",
      ["routes/sections.tsx", "routes/policy-setup.tsx"],
    ],
    [
      "/policies/set-up/US/regions/US-CA/x",
      ["routes/sections.tsx", "routes/policy-setup.tsx"],
    ],
    ["/policies/templates", ["routes/sections.tsx", "routes/templates.tsx"]],
    ["/policies/templates/JP", ["routes/sections.tsx", "routes/template.tsx"]],
    [
      "/policies/templates/US/regions/US-CA",
      ["routes/sections.tsx", "routes/template.tsx"],
    ],
    ["/entitlements", ["routes/sections.tsx", "routes/entitlements.tsx"]],
    ["/policies/entitlements", ["routes/entitlements-redirect.tsx"]],
    ["/workers", ["routes/workers-redirect.tsx"]],
    ["/workers/x", ["routes/worker-redirect.tsx"]],
    ["/timesheet-export", ["routes/timesheet-export.ts"]],
    ["/nudges/token", ["routes/nudge-token.ts"]],
    ["/home", ["routes/home-summary.ts"]],
    ["/auth/callback", ["routes/auth.ts"]],
  ])("serve %s", (path, files) => {
    expect(filesAt(path)).toEqual(files);
  });

  it.each([
    "/workers/x/edit",
    "/team/x/2026/y",
    "/team/x/time-off/2026/y",
    "/policies/NL/x/y",
    "/policies/templates/US/regions/US-CA/x",
    "/entities",
  ])("have no page for %s, which is not found", (path) => {
    expect(filesAt(path)).toEqual(["routes/not-found.tsx"]);
  });
});
