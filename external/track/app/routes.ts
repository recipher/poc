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
    route("pay-runs", "routes/pay-runs.tsx"),
    route("pay-groups", "routes/pay-groups.tsx"),
  ]),
  route("auth/*", "routes/auth.ts"),
  route("*", "routes/not-found.tsx"),
] satisfies RouteConfig;
