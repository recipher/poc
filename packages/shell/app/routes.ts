import { type RouteConfig, index, route } from "@react-router/dev/routes";

export default [
  index("routes/index.ts"),
  route("auth/*", "routes/auth.ts"),
  // A static path, which outranks `:app/*`, and no App's slug.
  route("page-views", "routes/page-views.ts"),
  route(":app/*", "routes/app-frame.tsx"),
] satisfies RouteConfig;
