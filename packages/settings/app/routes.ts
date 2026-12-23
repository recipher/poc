import {
  type RouteConfig,
  index,
  layout,
  route,
} from "@react-router/dev/routes";

export default [
  // The Sections, under their App header. `/` opens on My Information.
  layout("routes/settings.tsx", [
    index("routes/settings-index.tsx"),
    route("info", "routes/info.tsx"),
    // Where an Email change's link goes (ADR 0031), under My Information.
    route("info/confirm-email", "routes/confirm-email.tsx"),
    route("password", "routes/password.tsx"),
    route("notifications", "routes/notifications.tsx"),
    route("connections", "routes/connections.tsx"),
  ]),
  route("auth/*", "routes/auth.ts"),
  route("*", "routes/not-found.tsx"),
] satisfies RouteConfig;
