import {
  type RouteConfig,
  index,
  layout,
  route,
} from "@react-router/dev/routes";

export default [
  // Opens the first Section the User has.
  index("routes/home.tsx"),
  // The Sections every Section's page's App header shows.
  layout("routes/sections.tsx", [
    // The Worker's own Working pattern, read-only: a static segment, so it
    // wins over `:year?`.
    route("my-time-off/working-pattern", "routes/my-working-pattern.tsx"),
    route("my-time-off/:year?", "routes/my-time.tsx"),
    // A Worker's own Timesheet, a week at a time.
    route("my-timesheet", "routes/my-timesheet.tsx"),
    // Team's list, beside a Worker's page.
    route("team", "routes/team.tsx", [
      index("routes/team-index.tsx"),
      // A Worker's page: their header above their tabs, Time off,
      // Timesheet and Working pattern, each at its own address. The page's own address shows
      // the Time off tab.
      route(":workerId", "routes/team-worker.tsx", [
        route("time-off/:year?", "routes/team-worker-time-off.tsx"),
        // Their Timesheet: a static segment, so it wins over `:year?`.
        route("timesheet", "routes/team-worker-timesheet.tsx"),
        // Their Working patterns.
        route("working-pattern", "routes/team-worker-working-pattern.tsx"),
        route(":year?", "routes/team-worker-time-off.tsx", {
          id: "routes/team-worker-page",
        }),
      ]),
    ]),
    route("policies", "routes/policies-list.tsx", [
      index("routes/policies-index.tsx"),
      route("default", "routes/policies-default.tsx"),
      // The Workers no Region Policy reaches: a static segment, so it wins
      // over `:country`.
      route("no-region", "routes/policies-no-region.tsx"),
      route(":country/:accountId?", "routes/policy.tsx"),
      route(":country/regions/:region/:accountId?", "routes/policy.tsx", {
        id: "routes/region-policy",
      }),
    ]),
    // Setting a Policy up in one go, across the page too: a static segment,
    // so it wins over `:country`.
    route("policies/set-up/:country/:accountId?", "routes/policy-setup.tsx"),
    route(
      "policies/set-up/:country/regions/:region/:accountId?",
      "routes/policy-setup.tsx",
      { id: "routes/region-policy-setup" },
    ),
    // Every Country and Region template, across the page rather than beside
    // the Policies: a static segment, so it wins over `:country`.
    route("policies/templates", "routes/templates.tsx"),
    route("policies/templates/:country", "routes/template.tsx"),
    route(
      "policies/templates/:country/regions/:region",
      "routes/template.tsx",
      { id: "routes/region-template" },
    ),
    route("entitlements", "routes/entitlements.tsx"),
  ]),
  route("policies/entitlements", "routes/entitlements-redirect.tsx"),
  // The old Worker list and pages, now Team's.
  route("workers", "routes/workers-redirect.tsx"),
  route("workers/:id", "routes/worker-redirect.tsx"),
  // A Timesheet export: a CSV copy of one Worker's Timesheet, or of an
  // Account's Workers' Timesheets.
  route("timesheet-export", "routes/timesheet-export.ts"),
  // A token for a page to hear Time's Nudges: outside `/auth/`, so only a
  // live Session reaches it.
  route("nudges/token", "routes/nudge-token.ts"),
  // The Tools Time offers the Assistant, for the Shell's server alone.
  route("tools", "routes/tools.ts"),
  route("tools/:name", "routes/tool.ts"),
  // What Home shows of Time, for Home's server alone.
  route("home", "routes/home-summary.ts"),
  route("auth/*", "routes/auth.ts"),
  route("*", "routes/not-found.tsx"),
] satisfies RouteConfig;
