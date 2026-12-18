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
    // The Worker's page, its tabs its children.
    route("workers/:id", "routes/worker.tsx", [
      index("routes/worker-notes.tsx"),
      route("changes", "routes/worker-changes.tsx"),
    ]),
    route("workers/:id/edit", "routes/worker-edit.tsx"),
  ]),
  route("workers", "routes/workers-redirect.tsx"),
  route("nudges/token", "routes/nudge-token.ts"),
  // The Assistant's way in: only the Shell's server, with the credential.
  route("tools", "routes/tools.ts"),
  route("tools/:name", "routes/tool.ts"),
  route("auth/*", "routes/auth.ts"),
  route("*", "routes/not-found.tsx"),
] satisfies RouteConfig;
