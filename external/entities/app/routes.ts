import {
  type RouteConfig,
  index,
  layout,
  route,
} from "@react-router/dev/routes";

export default [
  index("routes/home.tsx"),
  // The App header, with the Sections, above every section's pages.
  layout("routes/sections.tsx", [
    // The list, beside a Legal Entity or Add.
    route("entities", "routes/legal-entities.tsx", [
      index("routes/legal-entities-index.tsx"),
      route("new", "routes/legal-entity-new.tsx"),
      // The Legal Entity's page and its tabs: Pay groups at the page's own
      // address, then Supplementary cycles, Workers, Holidays, at the
      // current year or the one given, and Changes.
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
      // Edit replaces the Legal Entity's page, its header and tab, as do
      // Add pay group, a Pay group's Edit, and Add and Edit supplementary cycle.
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
    // The Payroll providers list, beside a Payroll provider or Add.
    route("providers", "routes/payroll-providers.tsx", [
      index("routes/payroll-providers-index.tsx"),
      route("new", "routes/payroll-provider-new.tsx"),
      // The Payroll provider's page and its tabs: Used by at the page's own
      // address, then Members, Overseas basis, Holidays, at the current year
      // or the one given, and Changes.
      route(":id", "routes/payroll-provider.tsx", [
        index("routes/payroll-provider-used-by.tsx"),
        route("members", "routes/payroll-provider-members.tsx"),
        route("overseas-basis", "routes/payroll-provider-overseas-basis.tsx"),
        route("holidays/:year?", "routes/payroll-provider-holidays.tsx"),
        route("changes", "routes/payroll-provider-changes.tsx"),
      ]),
      // Edit replaces the Payroll provider's page, its header and tab.
      route(":id/edit", "routes/payroll-provider-edit.tsx"),
    ]),
    // The Milestone sets list, beside a Milestone set or Add.
    route("milestones", "routes/milestone-sets.tsx", [
      index("routes/milestone-sets-index.tsx"),
      route("new", "routes/milestone-set-new.tsx"),
      // The Milestone set's page, its latest version's Milestones, and its
      // tabs: Used by at the page's own address, then Versions and Changes.
      route(":id", "routes/milestone-set.tsx", [
        index("routes/milestone-set-used-by.tsx"),
        route("versions", "routes/milestone-set-versions.tsx"),
        route("changes", "routes/milestone-set-changes.tsx"),
      ]),
      // Edit replaces the Milestone set's page, its header and tabs, as
      // does one of its versions, read-only.
      route(":id/edit", "routes/milestone-set-edit.tsx"),
      route(":id/versions/:version", "routes/milestone-set-version.tsx"),
    ]),
    // The Schedules list, Legal Entities with their Pay groups, beside a
    // Pay group's page or Generate.
    route("schedules", "routes/schedules.tsx", [
      index("routes/schedules-index.tsx"),
      // Generate, the App header's Generate schedules, beside the list, its
      // Pay group, if any, in the search. A static segment, so it wins over
      // a Pay group's id.
      route("generate", "routes/schedules-generate.tsx"),
      // The Pay group's page and its tabs: Schedules at the page's own
      // address, then Generations, one of them opened out as its result,
      // and Changes.
      route(":payGroupId", "routes/schedules-pay-group.tsx", [
        index("routes/schedules-pay-group-schedules.tsx"),
        route(
          "generations/:generationId?",
          "routes/schedules-pay-group-generations.tsx",
        ),
        route("changes", "routes/schedules-pay-group-changes.tsx"),
      ]),
      // A Pay group's old Generate address, sent on to Generate.
      route(":payGroupId/generate", "routes/schedules-generate-redirect.tsx"),
      // What the Schedules tab's Add off-cycle dialog offers, and adds.
      route(":payGroupId/off-cycle", "routes/schedules-off-cycle.tsx"),
    ]),
    // Settings and its tabs: Working weeks, which it opens on, and Changes.
    route("settings", "routes/settings.tsx", [
      index("routes/settings-index.tsx"),
      route("working-weeks", "routes/settings-working-weeks.tsx"),
      route("changes", "routes/settings-changes.tsx"),
    ]),
    // An Operations team page's old address, sent on to its own under /teams.
    route(
      "settings/operations-teams/*",
      "routes/operations-teams-redirect.tsx",
    ),
    // The Operations teams list, beside an Operations team or Add.
    route("teams", "routes/operations-teams.tsx", [
      index("routes/operations-teams-index.tsx"),
      route("new", "routes/operations-team-new.tsx"),
      // The Operations team's page and its tabs: Used by at the page's own
      // address, then Members and Changes.
      route(":id", "routes/operations-team.tsx", [
        index("routes/operations-team-used-by.tsx"),
        route("members", "routes/operations-team-members.tsx"),
        route("changes", "routes/operations-team-changes.tsx"),
      ]),
      // Edit replaces the Operations team's page, its header and tab.
      route(":id/edit", "routes/operations-team-edit.tsx"),
      // The Used by tab's old address, sent on to the page.
      route(":id/used-by", "routes/operations-team-used-by-redirect.tsx"),
    ]),
  ]),
  // The two tool endpoints, for the Shell's server with the credential.
  route("tools", "routes/tools.ts"),
  route("tools/:name", "routes/tool.ts"),
  // What Home's server reads, with Home's credential.
  route("home", "routes/home-summary.ts"),
  route("auth/*", "routes/auth.ts"),
  route("*", "routes/not-found.tsx"),
] satisfies RouteConfig;
