import {
  type RouteConfig,
  index,
  layout,
  route,
} from "@react-router/dev/routes";

export default [
  layout("routes/sections.tsx", [
    layout("routes/countries.tsx", [
      index("routes/countries-index.tsx"),
      route("countries/:country", "routes/country.tsx"),
      route("countries/:country/:year", "routes/country-year.tsx", [
        route("holidays/new", "routes/holiday-new.tsx"),
        route("holidays/:id", "routes/holiday.tsx", [
          index("routes/holiday-details.tsx"),
          route("changes", "routes/holiday-changes.tsx"),
        ]),
        route("holidays/:id/edit", "routes/holiday-edit.tsx"),
      ]),
      route("sync", "routes/sync.tsx"),
    ]),
    // Not an index route, whose forms would leave `?index` in the address.
    layout("routes/working-weeks.tsx", [
      route("working-weeks", "routes/working-weeks-grid.tsx"),
      route("working-weeks/changes", "routes/working-weeks-changes.tsx"),
    ]),
  ]),
  route("auth/*", "routes/auth.ts"),
  route("tools", "routes/tools.ts"),
  route("tools/:name", "routes/tool.ts"),
  route("*", "routes/not-found.tsx"),
] satisfies RouteConfig;
