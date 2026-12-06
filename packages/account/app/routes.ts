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
    route("accounts/:id", "routes/account.tsx"),
    route("accounts/:id/edit", "routes/account-edit.tsx"),
  ]),
  route("accounts", "routes/accounts-redirect.tsx"),
  route("nudges/token", "routes/nudge-token.ts"),
  route("auth/*", "routes/auth.ts"),
  route("*", "routes/not-found.tsx"),
] satisfies RouteConfig;
