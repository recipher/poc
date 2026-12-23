import {
  type RouteConfig,
  index,
  layout,
  route,
} from "@react-router/dev/routes";

export default [
  // Opens at Pay runs, every role's landing page.
  index("routes/home.tsx"),
  // The App header, with the Sections, above every Section's pages.
  layout("routes/sections.tsx", [
    // The Pay runs list, beside a Pay run's page and its tabs: Milestones
    // at the page's own address, then Notes, Versions (each version at
    // its own address) and Changes.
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
    // A Schedule's Pay run, by the Schedule's id, as Entities links it:
    // it opens the Pay run's page.
    route("schedules/:scheduleId", "routes/scheduled-pay-run.tsx"),
    // The Pay groups list, beside a Pay group's page: its Pay runs.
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
