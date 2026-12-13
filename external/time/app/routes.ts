import {
  type RouteConfig,
  index,
  layout,
  route,
} from "@react-router/dev/routes";

export default [
  // Opens the first section the User has.
  index("routes/home.tsx"),
  // The sections strip across the top of every section's pages.
  layout("routes/sections.tsx", [
    route("my-time/:year?", "routes/my-time.tsx"),
    route("team", "routes/team.tsx"),
    // Policies and its tabs: a Policy, by its layer, and Entitlements.
    route("policies", "routes/policies.tsx", [
      index("routes/policies-index.tsx"),
      route("default", "routes/policies-default.tsx"),
      route("entitlements", "routes/policies-entitlements.tsx"),
    ]),
  ]),
  // Worker's routes with nothing that writes, until Team's list replaces
  // them: no add or edit, no tabs, no Nudges.
  route("workers", "routes/workers.tsx", [
    index("routes/workers-index.tsx"),
    route(":id", "routes/worker.tsx"),
  ]),
  route("auth/*", "routes/auth.ts"),
  route("*", "routes/not-found.tsx"),
] satisfies RouteConfig;
