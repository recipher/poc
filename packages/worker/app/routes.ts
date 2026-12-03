import { type RouteConfig, index, route } from "@react-router/dev/routes";

export default [
  index("routes/home.tsx"),
  route("jobs/:id", "routes/job.tsx"),
  route("*", "routes/not-found.tsx"),
] satisfies RouteConfig;
