import {
  type RouteConfig,
  index,
  layout,
  route,
} from "@react-router/dev/routes";

export default [
  index("routes/home.tsx"),
  // The sections strip across the top of every section's pages. Only Legal
  // Entities is live: Milestones, Schedules and Settings have no routes.
  layout("routes/sections.tsx", [
    // The list, beside a Legal Entity or Add.
    route("entities", "routes/legal-entities.tsx", [
      index("routes/legal-entities-index.tsx"),
      route("new", "routes/legal-entity-new.tsx"),
      // The Legal Entity's page and its tabs: Pay groups at the page's own
      // address, then Changes.
      route(":id", "routes/legal-entity.tsx", [
        index("routes/legal-entity-pay-groups.tsx"),
        route("changes", "routes/legal-entity-changes.tsx"),
      ]),
      // Edit replaces the Legal Entity's page, its header and tab, as do
      // Add pay group and a Pay group's Edit.
      route(":id/edit", "routes/legal-entity-edit.tsx"),
      route(":id/pay-groups/new", "routes/pay-group-new.tsx"),
      route(":id/pay-groups/:payGroupId/edit", "routes/pay-group-edit.tsx"),
    ]),
  ]),
  route("auth/*", "routes/auth.ts"),
  route("*", "routes/not-found.tsx"),
] satisfies RouteConfig;
