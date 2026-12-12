import { type RouteConfig, index, route } from "@react-router/dev/routes";

export default [
  // A placeholder until the Worker list lands.
  index("routes/home.tsx"),
  route("auth/*", "routes/auth.ts"),
  route("*", "routes/not-found.tsx"),
] satisfies RouteConfig;
