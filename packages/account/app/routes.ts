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
      route("notes", "routes/account-notes.tsx"),
      route("changes", "routes/account-changes.tsx"),
    ]),
    route("accounts/:id/edit", "routes/account-edit.tsx"),
  ]),
  route("accounts", "routes/accounts-redirect.tsx"),
  // PROTOTYPE (wayfinder #318), throwaway: the App with only one Account.
  route("prototype/one-record", "routes/prototype-one-record-start.tsx"),
  route("prototype/one-record/:id", "routes/prototype-one-record.tsx", [
    index("routes/account-workers.tsx", { id: "prototype-workers" }),
    route("notes", "routes/account-notes.tsx", { id: "prototype-notes" }),
    route("changes", "routes/account-changes.tsx", {
      id: "prototype-changes",
    }),
  ]),
  route("nudges/token", "routes/nudge-token.ts"),
  route("auth/*", "routes/auth.ts"),
  route("*", "routes/not-found.tsx"),
] satisfies RouteConfig;
