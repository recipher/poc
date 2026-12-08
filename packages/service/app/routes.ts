import { type RouteConfig, index, route } from "@react-router/dev/routes";

export default [
  index("routes/service.tsx"),
  route("trails/:sid", "routes/trail.tsx"),
  route("auth/*", "routes/auth.ts"),
  route("*", "routes/not-found.tsx"),
] satisfies RouteConfig;
