import { type RouteConfig, index, route } from "@react-router/dev/routes";

export default [
  index("routes/service.tsx"),
  // PROTOTYPE, throw away (issue #330).
  route("prototype/trail", "routes/prototype-trail.tsx"),
  route("auth/*", "routes/auth.ts"),
  route("*", "routes/not-found.tsx"),
] satisfies RouteConfig;
