import {
  CalendarIcon,
  Cog6ToothIcon,
  HomeIcon,
  IdentificationIcon,
  InboxIcon,
  ShieldCheckIcon,
  UserCircleIcon,
  UsersIcon,
} from "@heroicons/react/20/solid";
import type { ComponentType } from "react";

/**
 * The Apps, in sidebar order. The Shell serves each at `/<slug>`.
 * Icons are Heroicons' 20px solid set, drawn for the size the sidebar shows them at.
 * An App with a `role` is only for Users with that Auth0 role (ADR 0004):
 * the others don't see it at all. An App with `placement: "footer"` is pinned
 * to the bottom of the sidebar, apart from the main list; one with
 * `placement: "header"` has no sidebar entry at all, being reached from the
 * header (the Inbox, from the Notification bell; Settings, from the user
 * menu). An App that's `separated`
 * has a line between it and the entries above it. An App that `notifies`
 * has Notifications made about its records, so it's a folder in the Inbox.
 * An External App (Holidays) is listed like any other: only the infra
 * differs, and adding it is its Admission (ADR 0023).
 */
export const apps = [
  { slug: "home", label: "Home", icon: HomeIcon },
  { slug: "worker", label: "Worker", icon: UsersIcon, notifies: true },
  {
    slug: "account",
    label: "Account",
    icon: IdentificationIcon,
    notifies: true,
  },
  {
    slug: "holidays",
    label: "Holidays",
    icon: CalendarIcon,
    separated: true,
    role: "administrator",
    notifies: true,
  },
  {
    slug: "access",
    label: "Access",
    icon: ShieldCheckIcon,
    role: "administrator",
  },
  {
    slug: "service",
    label: "Service",
    icon: Cog6ToothIcon,
    role: "administrator",
    placement: "footer",
  },
  { slug: "inbox", label: "Inbox", icon: InboxIcon, placement: "header" },
  {
    slug: "settings",
    label: "Settings",
    icon: UserCircleIcon,
    placement: "header",
  },
] as const;

export type App = (typeof apps)[number];
export type AppSlug = App["slug"];

/**
 * Every App's slug: those the Shell frames, and so those a Navigation
 * request may name, in the sidebar or not.
 */
export const appSlugs: readonly AppSlug[] = apps.map((app) => app.slug);

/**
 * An Unmigrated Application: one the navigation lists but the Shell doesn't
 * show, so choosing it leaves the Shell for its address, `href`. It isn't an
 * App, so its `slug` names no App and nothing frames it. Once it moves into
 * the Shell, its Admission makes it an External App, listed in `apps`.
 */
export interface UnmigratedApplication {
  slug: string;
  label: string;
  /** Its address, outside the Shell. */
  href: string;
  /** A Heroicon from the 20px solid set, as an App's. */
  icon: ComponentType<{ className?: string }>;
}

/**
 * The Unmigrated Applications, in sidebar order, below the Apps (and above
 * the footer's). None yet: there's no application outside the Shell to
 * list. The navigation and Trails handle any all the same, so adding one is
 * adding it here.
 */
export const unmigratedApplications: readonly UnmigratedApplication[] = [];

/** An App Notifications come from. */
export type NotifyingApp = Extract<App, { notifies: true }>;

/** The slug of an App Notifications come from. */
export type NotifyingAppSlug = NotifyingApp["slug"];

/**
 * The Apps Notifications come from, in sidebar order: the Inbox's folders,
 * and the rows of Settings' Notification preferences.
 */
export const notifyingApps: readonly NotifyingApp[] = apps.filter(
  (app): app is NotifyingApp => "notifies" in app && app.notifies,
);

/**
 * The Novu workflow each App's Notifications are triggered on (ADR 0032):
 * Novu keeps a Notification preference per workflow, so one per App.
 * `@poc/inbox`'s `setUpNovu` makes them, and `InboxSubscriber` triggers them,
 * by its own constants: its `novu/setup.test.ts` checks they agree.
 */
export const notificationWorkflows = {
  worker: "worker-changed",
  account: "account-changed",
  holidays: "holidays-sync-finished",
} as const satisfies Record<NotifyingAppSlug, string>;

export function findApp(slug: string | undefined): App | undefined {
  return apps.find((app) => app.slug === slug);
}

/** The Unmigrated Application with `slug`, if there's one. */
export function findUnmigrated(
  slug: string | undefined,
): UnmigratedApplication | undefined {
  return unmigratedApplications.find((app) => app.slug === slug);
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
