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
    [
      "/entities/01KJ4M8Z2B3W5Q6R7T8V9XYZA1",
      [
        "routes/sections.tsx",
        "routes/legal-entities.tsx",
        "routes/legal-entity.tsx",
        "routes/legal-entity-pay-groups.tsx",
      ],
    ],
    [
      "/entities/01KJ4M8Z2B3W5Q6R7T8V9XYZA1/changes",
      [
        "routes/sections.tsx",
        "routes/legal-entities.tsx",
        "routes/legal-entity.tsx",
        "routes/legal-entity-changes.tsx",
      ],
    ],
    [
      "/entities/new",
      [
        "routes/sections.tsx",
        "routes/legal-entities.tsx",
        "routes/legal-entity-new.tsx",
      ],
    ],
    [
      "/entities/01KJ4M8Z2B3W5Q6R7T8V9XYZA1/edit",
      [
        "routes/sections.tsx",
        "routes/legal-entities.tsx",
        "routes/legal-entity-edit.tsx",
      ],
    ],
    [
      "/entities/01KJ4M8Z2B3W5Q6R7T8V9XYZA1/pay-groups/new",
      [
        "routes/sections.tsx",
        "routes/legal-entities.tsx",
        "routes/pay-group-new.tsx",
      ],
    ],
    [
      "/entities/01KJ4M8Z2B3W5Q6R7T8V9XYZA1/pay-groups/01KJ4M8Z2B3W5Q6R7T8V9PG001/edit",
      [
        "routes/sections.tsx",
        "routes/legal-entities.tsx",
        "routes/pay-group-edit.tsx",
      ],
    ],
    [
      "/providers",
      [
        "routes/sections.tsx",
        "routes/payroll-providers.tsx",
        "routes/payroll-providers-index.tsx",
      ],
    ],
    [
      "/providers/new",
      [
        "routes/sections.tsx",
        "routes/payroll-providers.tsx",
        "routes/payroll-provider-new.tsx",
      ],
    ],
    [
      "/providers/01KJ4M8Z2B3W5Q6R7T8V9PP001",
      [
        "routes/sections.tsx",
        "routes/payroll-providers.tsx",
        "routes/payroll-provider.tsx",
        "routes/payroll-provider-used-by.tsx",
      ],
    ],
    [
      "/providers/01KJ4M8Z2B3W5Q6R7T8V9PP001/changes",
      [
        "routes/sections.tsx",
        "routes/payroll-providers.tsx",
        "routes/payroll-provider.tsx",
        "routes/payroll-provider-changes.tsx",
      ],
    ],
    [
      "/providers/01KJ4M8Z2B3W5Q6R7T8V9PP001/edit",
      [
        "routes/sections.tsx",
        "routes/payroll-providers.tsx",
        "routes/payroll-provider-edit.tsx",
      ],
    ],
    [
      "/milestones",
      [
        "routes/sections.tsx",
        "routes/milestone-sets.tsx",
        "routes/milestone-sets-index.tsx",
      ],
    ],
    [
      "/milestones/01KJ4M8Z2B3W5Q6R7T8V9MS001",
      [
        "routes/sections.tsx",
        "routes/milestone-sets.tsx",
        "routes/milestone-set.tsx",
        "routes/milestone-set-used-by.tsx",
      ],
    ],
    [
      "/milestones/01KJ4M8Z2B3W5Q6R7T8V9MS001/changes",
      [
        "routes/sections.tsx",
        "routes/milestone-sets.tsx",
        "routes/milestone-set.tsx",
        "routes/milestone-set-changes.tsx",
      ],
    ],
    [
      "/milestones/01KJ4M8Z2B3W5Q6R7T8V9MS001/versions",
      [
        "routes/sections.tsx",
        "routes/milestone-sets.tsx",
        "routes/milestone-set.tsx",
        "routes/milestone-set-versions.tsx",
      ],
    ],
    [
      "/milestones/01KJ4M8Z2B3W5Q6R7T8V9MS001/versions/2",
      [
        "routes/sections.tsx",
        "routes/milestone-sets.tsx",
        "routes/milestone-set-version.tsx",
      ],
    ],
    [
      "/milestones/new",
      [
        "routes/sections.tsx",
        "routes/milestone-sets.tsx",
        "routes/milestone-set-new.tsx",
      ],
    ],
    [
      "/milestones/01KJ4M8Z2B3W5Q6R7T8V9MS001/edit",
      [
        "routes/sections.tsx",
        "routes/milestone-sets.tsx",
        "routes/milestone-set-edit.tsx",
      ],
    ],
    ["/auth/callback", ["routes/auth.ts"]],
  ])("serve %s", (path, files) => {
    expect(filesAt(path)).toEqual(files);
  });

  it.each([
    "/schedules",
    "/settings",
    "/entities/x/details",
    "/entities/x/changes/2",
    "/entities/x/pay-groups",
    "/entities/x/pay-groups/y",
    "/providers/x/used-by",
    "/providers/x/changes/2",
    "/milestones/x/changes/2",
    "/milestones/x/versions/2/edit",
  ])("have no page for %s, which is not found", (path) => {
    expect(filesAt(path)).toEqual(["routes/not-found.tsx"]);
  });
});
