import {
  type RouteConfig,
  index,
  layout,
  route,
} from "@react-router/dev/routes";

export default [
  // The tabs, under their TabBar. `/` opens on My Information.
  layout("routes/settings.tsx", [
    index("routes/settings-index.tsx"),
    route("info", "routes/info.tsx"),
    route("password", "routes/password.tsx"),
    route("notifications", "routes/notifications.tsx"),
  ]),
  route("auth/*", "routes/auth.ts"),
  route("*", "routes/not-found.tsx"),
] satisfies RouteConfig;
