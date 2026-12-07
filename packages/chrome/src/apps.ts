import {
  Cog6ToothIcon,
  HomeIcon,
  IdentificationIcon,
  InboxIcon,
  ShieldCheckIcon,
  UsersIcon,
} from "@heroicons/react/20/solid";

/**
 * The Apps, in sidebar order. The Shell serves each at `/<slug>`.
 * Icons are Heroicons' 20px solid set, drawn for the size the sidebar shows them at.
 * An App with a `role` is only for Users with that Auth0 role (ADR 0004):
 * the others don't see it at all. An App with `placement: "footer"` is pinned
 * to the bottom of the sidebar, apart from the main list; one with
 * `placement: "header"` has no sidebar entry at all, being reached from the
 * header (the Inbox, from the Notification bell). An App that's `separated`
 * has a line between it and the entries above it.
 */
export const apps = [
  { slug: "home", label: "Home", icon: HomeIcon },
  { slug: "worker", label: "Worker", icon: UsersIcon },
  { slug: "account", label: "Account", icon: IdentificationIcon },
  {
    slug: "access",
    label: "Access",
    icon: ShieldCheckIcon,
    role: "administrator",
    separated: true,
  },
  {
    slug: "service",
    label: "Service",
    icon: Cog6ToothIcon,
    role: "administrator",
    placement: "footer",
  },
  { slug: "inbox", label: "Inbox", icon: InboxIcon, placement: "header" },
] as const;

export type App = (typeof apps)[number];
export type AppSlug = App["slug"];

/**
 * Every App's slug: those the Shell frames, and so those a Navigation
 * request may name, in the sidebar or not.
 */
export const appSlugs: readonly AppSlug[] = apps.map((app) => app.slug);

export function findApp(slug: string | undefined): App | undefined {
  return apps.find((app) => app.slug === slug);
}

/**
 * Whether a User with `roles` (the names of their Auth0 roles) may see an
 * App: any App without a `role`, and one with a `role` they have.
 */
export function canSee(app: App, roles: readonly string[]): boolean {
  return !("role" in app) || roles.includes(app.role);
}

/**
 * Whether a User with `roles` may use the App at `slug`: the check an App
 * makes of its own pages, the same one the Shell makes to show it.
 */
export function canUse(slug: AppSlug, roles: readonly string[]): boolean {
  return canSee(findApp(slug)!, roles);
}
