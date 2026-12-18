import {
  type RouteConfig,
  index,
  layout,
  route,
} from "@react-router/dev/routes";

export default [
  // Three columns, each a nested route: the Countries, a Country's year, and
  // a Holiday or Add.
  layout("routes/countries.tsx", [
    index("routes/countries-index.tsx"),
    route("countries/:country", "routes/country.tsx"),
    route("countries/:country/:year", "routes/country-year.tsx", [
      route("holidays/new", "routes/holiday-new.tsx"),
      // The Holiday's page, its tabs its children.
      route("holidays/:id", "routes/holiday.tsx", [
        index("routes/holiday-details.tsx"),
        route("changes", "routes/holiday-changes.tsx"),
      ]),
      route("holidays/:id/edit", "routes/holiday-edit.tsx"),
    ]),
    // Sync, in place of the second and third columns.
    route("sync", "routes/sync.tsx"),
  ]),
  route("auth/*", "routes/auth.ts"),
  // The Tools Holidays offers the Assistant, for the Shell's server alone.
  route("tools", "routes/tools.ts"),
  route("tools/:name", "routes/tool.ts"),
  route("*", "routes/not-found.tsx"),
] satisfies RouteConfig;
