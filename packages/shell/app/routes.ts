import { type RouteConfig, index, route } from "@react-router/dev/routes";

export default [
  index("routes/index.ts"),
  route("auth/logout", "routes/auth-logout.prototype.ts"),
  route(":app/*", "routes/app-frame.tsx"),
] satisfies RouteConfig;
