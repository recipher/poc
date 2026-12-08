import {
  type RouteConfig,
  index,
  layout,
  route,
} from "@react-router/dev/routes";

export default [
  // The Countries column, beside the Country picked.
  layout("routes/countries.tsx", [
    index("routes/countries-index.tsx"),
    route("countries/:country", "routes/country.tsx"),
    route("countries/:country/:year", "routes/country-year.tsx"),
  ]),
  route("auth/*", "routes/auth.ts"),
  route("*", "routes/not-found.tsx"),
] satisfies RouteConfig;
