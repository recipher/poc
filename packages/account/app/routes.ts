import {
  type RouteConfig,
  index,
  layout,
  route,
} from "@react-router/dev/routes";

export default [
  layout("routes/accounts.tsx", [
    index("routes/accounts-index.tsx"),
    route("accounts/new", "routes/account-new.tsx"),
    // The Account's page, its tabs its children.
    route("accounts/:id", "routes/account.tsx", [
      index("routes/account-workers.tsx"),
      route("legal-entities", "routes/account-legal-entities.tsx"),
      route("holidays/:year?", "routes/account-holidays.tsx"),
      route("notes", "routes/account-notes.tsx"),
      route("members", "routes/account-members.tsx"),
      route("changes", "routes/account-changes.tsx"),
    ]),
    route("accounts/:id/edit", "routes/account-edit.tsx"),
  ]),
  route("accounts", "routes/accounts-redirect.tsx"),
  route("nudges/token", "routes/nudge-token.ts"),
  // The Assistant's way in: only the Shell's server, with the credential.
  route("tools", "routes/tools.ts"),
  route("tools/:name", "routes/tool.ts"),
  route("auth/*", "routes/auth.ts"),
  route("*", "routes/not-found.tsx"),
] satisfies RouteConfig;
