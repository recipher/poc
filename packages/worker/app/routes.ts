import {
  type RouteConfig,
  index,
  layout,
  route,
} from "@react-router/dev/routes";

export default [
  layout("routes/workers.tsx", [
    index("routes/workers-index.tsx"),
    route("workers/:id", "routes/worker.tsx"),
  ]),
  route("workers", "routes/workers-redirect.tsx"),
  route("auth/*", "routes/auth.ts"),
  route("*", "routes/not-found.tsx"),
] satisfies RouteConfig;
