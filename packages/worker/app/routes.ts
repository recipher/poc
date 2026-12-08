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
  // PROTOTYPE (wayfinder #318), throwaway: the App with only one Worker.
  route("prototype/one-record", "routes/prototype-one-record-start.tsx"),
  route("prototype/one-record/:id", "routes/prototype-one-record.tsx", [
    index("routes/worker-notes.tsx", { id: "prototype-notes" }),
    route("changes", "routes/worker-changes.tsx", { id: "prototype-changes" }),
  ]),
  route("nudges/token", "routes/nudge-token.ts"),
  route("auth/*", "routes/auth.ts"),
  route("*", "routes/not-found.tsx"),
] satisfies RouteConfig;
