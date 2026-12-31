import {
  type RouteConfig,
  index,
  layout,
  route,
} from "@react-router/dev/routes";

export default [
  index("routes/home.tsx"),
  layout("routes/sections.tsx", [
    route("entities", "routes/legal-entities.tsx", [
      index("routes/legal-entities-index.tsx"),
      route("new", "routes/legal-entity-new.tsx"),
      route(":id", "routes/legal-entity.tsx", [
        index("routes/legal-entity-pay-groups.tsx"),
        route(
          "supplementary-cycles",
          "routes/legal-entity-supplementary-cycles.tsx",
        ),
        route("workers", "routes/legal-entity-workers.tsx"),
        route("holidays/:year?", "routes/legal-entity-holidays.tsx"),
        route("changes", "routes/legal-entity-changes.tsx"),
      ]),
      route(":id/edit", "routes/legal-entity-edit.tsx"),
      route(":id/pay-groups/new", "routes/pay-group-new.tsx"),
      route(":id/pay-groups/:payGroupId/edit", "routes/pay-group-edit.tsx"),
      route(
        ":id/pay-groups/:payGroupId/supplementary-cycles/new",
        "routes/supplementary-cycle-new.tsx",
      ),
      route(
        ":id/pay-groups/:payGroupId/supplementary-cycles/:cycleId/edit",
        "routes/supplementary-cycle-edit.tsx",
      ),
    ]),
    route("providers", "routes/payroll-providers.tsx", [
      index("routes/payroll-providers-index.tsx"),
      route("new", "routes/payroll-provider-new.tsx"),
      route(":id", "routes/payroll-provider.tsx", [
        index("routes/payroll-provider-used-by.tsx"),
        route("members", "routes/payroll-provider-members.tsx"),
        route("overseas-basis", "routes/payroll-provider-overseas-basis.tsx"),
        route("holidays/:year?", "routes/payroll-provider-holidays.tsx"),
        route("changes", "routes/payroll-provider-changes.tsx"),
      ]),
      route(":id/edit", "routes/payroll-provider-edit.tsx"),
    ]),
    route("milestones", "routes/milestone-sets.tsx", [
      index("routes/milestone-sets-index.tsx"),
      route("new", "routes/milestone-set-new.tsx"),
      route(":id", "routes/milestone-set.tsx", [
        index("routes/milestone-set-used-by.tsx"),
        route("versions", "routes/milestone-set-versions.tsx"),
        route("changes", "routes/milestone-set-changes.tsx"),
      ]),
      route(":id/edit", "routes/milestone-set-edit.tsx"),
      route(":id/versions/:version", "routes/milestone-set-version.tsx"),
    ]),
    route("schedules", "routes/schedules.tsx", [
      index("routes/schedules-index.tsx"),
      route("generate", "routes/schedules-generate.tsx"),
      route(":payGroupId", "routes/schedules-pay-group.tsx", [
        index("routes/schedules-pay-group-schedules.tsx"),
        route(
          "generations/:generationId?",
          "routes/schedules-pay-group-generations.tsx",
        ),
        route("changes", "routes/schedules-pay-group-changes.tsx"),
      ]),
      route("bulk-generations", "routes/schedules-bulk-generations.tsx"),
      route(
        "bulk-generations/:bulkGenerationId",
        "routes/schedules-bulk-generation.tsx",
      ),
      route(":payGroupId/generate", "routes/schedules-generate-redirect.tsx"),
      route(":payGroupId/off-cycle", "routes/schedules-off-cycle.tsx"),
    ]),
    ...["settings", "settings/working-weeks", "settings/changes"].map((path) =>
      route(path, "routes/settings-redirect.tsx", { id: path }),
    ),
    route(
      "settings/operations-teams/*",
      "routes/operations-teams-redirect.tsx",
    ),
    route("teams", "routes/operations-teams.tsx", [
      index("routes/operations-teams-index.tsx"),
      route("new", "routes/operations-team-new.tsx"),
      route(":id", "routes/operations-team.tsx", [
        index("routes/operations-team-used-by.tsx"),
        route("members", "routes/operations-team-members.tsx"),
        route("changes", "routes/operations-team-changes.tsx"),
      ]),
      route(":id/edit", "routes/operations-team-edit.tsx"),
    ]),
  ]),
  route("tools", "routes/tools.ts"),
  route("tools/:name", "routes/tool.ts"),
  route("home", "routes/home-summary.ts"),
  route("auth/*", "routes/auth.ts"),
  route("*", "routes/not-found.tsx"),
] satisfies RouteConfig;
