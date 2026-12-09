import {
  type RouteConfig,
  layout,
  index,
  route,
} from "@react-router/dev/routes";

export default [
  // The Trails are Service's default page: its `/` and `/trails` both show
  // the search beside "Pick a Session.".
  layout("routes/trails.tsx", [
    index("routes/trails-index.tsx"),
    route("trails", "routes/trails-index.tsx", { id: "routes/trails-picker" }),
    route("trails/:sid", "routes/trail.tsx"),
  ]),
  route("auth/*", "routes/auth.ts"),
  route("*", "routes/not-found.tsx"),
] satisfies RouteConfig;
