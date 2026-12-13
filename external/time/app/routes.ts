import {
  type RouteConfig,
  index,
  layout,
  route,
} from "@react-router/dev/routes";

// Worker's routes with nothing that writes: no add or edit, no tabs, no
// Nudges.
export default [
  layout("routes/workers.tsx", [
    index("routes/workers-index.tsx"),
    route("workers/:id", "routes/worker.tsx"),
  ]),
  route("workers", "routes/workers-redirect.tsx"),
  // PROTOTYPE (#659), throwaway: My time's variants.
  route("my-time", "routes/my-time-prototype.tsx"),
  // PROTOTYPE (#660), throwaway: Team's variants.
  route("team", "routes/team-prototype.tsx"),
  // PROTOTYPE (#662), throwaway: Policies' variants.
  route("policies", "routes/policies-prototype.tsx"),
  route("auth/*", "routes/auth.ts"),
  route("*", "routes/not-found.tsx"),
] satisfies RouteConfig;
