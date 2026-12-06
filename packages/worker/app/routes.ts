import {
  type RouteConfig,
  index,
  layout,
  route,
} from "@react-router/dev/routes";

export default [
  layout("routes/workers.tsx", [
    index("routes/workers-index.tsx"),
    route("workers/new", "routes/worker-new.tsx"),
    route("workers/:id", "routes/worker.tsx"),
    route("workers/:id/edit", "routes/worker-edit.tsx"),
  ]),
  route("workers", "routes/workers-redirect.tsx"),
  route("nudges/token", "routes/nudge-token.ts"),
  route("auth/*", "routes/auth.ts"),
  route("*", "routes/not-found.tsx"),
] satisfies RouteConfig;
