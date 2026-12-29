import {
  type RouteConfig,
  index,
  layout,
  route,
} from "@react-router/dev/routes";

export default [
  index("routes/home.tsx"),
  layout("routes/sections.tsx", [
    route("pay-runs", "routes/pay-runs.tsx", [
      index("routes/pay-runs-index.tsx"),
      route(":payRunId", "routes/pay-run.tsx", [
        index("routes/pay-run-milestones.tsx"),
        route("notes", "routes/pay-run-notes.tsx"),
        route("versions", "routes/pay-run-versions.tsx"),
        route("versions/:number", "routes/pay-run-version.tsx"),
        route("changes", "routes/pay-run-changes.tsx"),
      ]),
    ]),
    route("schedules/:scheduleId", "routes/scheduled-pay-run.tsx"),
    route("pay-groups", "routes/pay-groups.tsx", [
      index("routes/pay-groups-index.tsx"),
      route(":payGroupId", "routes/pay-group.tsx"),
    ]),
  ]),
  route("auth/*", "routes/auth.ts"),
  // Track's Tools, for the Shell's server and the MCP gateway alone: listed,
  // and each run, with the credential (ADR 0091).
  route("tools", "routes/tools.ts"),
  route("tools/:name", "routes/tool.ts"),
  // A token for a page to hear Track's Nudges: outside `/auth/`, so only a
  // live Session reaches it.
  route("nudges/token", "routes/nudge-token.ts"),
  route("*", "routes/not-found.tsx"),
] satisfies RouteConfig;
