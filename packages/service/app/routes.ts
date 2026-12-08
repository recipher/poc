import { type RouteConfig, index, route } from "@react-router/dev/routes";

export default [
  index("routes/service.tsx"),
  route("trails", "routes/trails.tsx", [
    index("routes/trails-index.tsx"),
    route(":sid", "routes/trail.tsx"),
  ]),
  route("auth/*", "routes/auth.ts"),
  route("*", "routes/not-found.tsx"),
] satisfies RouteConfig;
