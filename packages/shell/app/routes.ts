import {
  type RouteConfig,
  index,
  prefix,
  route,
} from "@react-router/dev/routes";

/**
 * The first segments of the Shell's own static paths, which outrank
 * `:app/*`: no App may take one as its slug, or it would be shadowed.
 */
export const reservedSlugs = [
  "auth",
  "page-views",
  "planned-maintenance",
  "assistant",
] as const;

export default [
  index("routes/index.ts"),
  route("auth/*", "routes/auth.ts"),
  route("page-views", "routes/page-views.ts"),
  route("planned-maintenance", "routes/planned-maintenance.ts"),
  // The Assistant's routes, same-origin, behind the auth middleware.
  ...prefix("assistant", [
    route("replies", "routes/assistant-replies.ts"),
    route("conversations", "routes/assistant-conversations.ts"),
    route("replies/stop", "routes/assistant-replies-stop.ts"),
    route("conversations/:id", "routes/assistant-conversation.ts"),
    route("proposals/cancel", "routes/assistant-proposals-cancel.ts"),
    route("proposals/confirm", "routes/assistant-proposals-confirm.ts"),
  ]),
  route(":app/*", "routes/app-frame.tsx"),
] satisfies RouteConfig;
