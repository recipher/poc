import {
  CalendarIcon,
  Cog6ToothIcon,
  CurrencyDollarIcon,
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
 * An App that's `gated` is shown only to the Users FGA says may view it
 * (`can_view` on `app:<slug>`, ADR 0036): the others don't see it at all.
 * Home, Inbox and Settings aren't gated, so every User sees them. An App
 * with `placement: "footer"` is pinned to the bottom of the sidebar, apart from the main list; one with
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
  {
    slug: "worker",
    label: "Worker",
    icon: UsersIcon,
    gated: true,
    notifies: true,
  },
  {
    slug: "account",
    label: "Account",
    icon: IdentificationIcon,
    gated: true,
    notifies: true,
  },
  {
    slug: "holidays",
    label: "Holidays",
    icon: CalendarIcon,
    separated: true,
    gated: true,
    notifies: true,
  },
  {
    slug: "access",
    label: "Access",
    icon: ShieldCheckIcon,
    gated: true,
  },
  {
    slug: "service",
    label: "Service",
    icon: Cog6ToothIcon,
    gated: true,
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
 * show, so choosing it leaves the Shell for its address. It isn't an App, so
 * its `slug` names no App and nothing frames it. Once it moves into the
 * Shell, its Admission makes it an External App, listed in `apps` at the
 * same position under the same slug.
 *
 * Its entry holds only what's the same on every stage. Its address differs
 * from stage to stage, so infra declares it, and the Shell's server resolves
 * it from the application's link: chrome never holds it, so an External
 * App's vendored copy never carries a stale one.
 */
export interface UnmigratedApplication<Slug extends string = UnmigratedSlug> {
  slug: Slug;
  label: string;
  /** A Heroicon from the 20px solid set, as an App's. */
  icon: ComponentType<{ className?: string }>;
  /**
   * Shown only to the Users FGA says may view it (`can_view` on
   * `app:<slug>`, ADR 0036), and hidden while FGA is unavailable, as a
   * gated App is. One that isn't gated is shown to every User.
   */
  gated?: boolean;
  /** The slug of the App it follows in the sidebar. */
  after: AppSlug;
}

/**
 * The Unmigrated Applications. Each sits in the sidebar right after the App
 * its `after` names. The navigation and Trails handle any all the same, so
 * adding one is adding it here, its address in infra and, if it's gated,
 * its FGA tuples in `@poc/fga`'s model.
 *
 * Payroll is shown to Administrators and to whoever owns an Account.
 */
export const unmigratedApplications = [
  {
    slug: "payroll",
    label: "Payroll",
    icon: CurrencyDollarIcon,
    gated: true,
    after: "account",
  },
] as const satisfies readonly UnmigratedApplication<string>[];

/** An Unmigrated Application's slug. */
export type UnmigratedSlug = (typeof unmigratedApplications)[number]["slug"];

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
 * The gated Apps and Unmigrated Applications a User sees, as `@poc/fga`'s
 * `visibleApps()` answers (their slugs), or `"unavailable"` when FGA didn't
 * answer: then the User sees only the entries that aren't gated, such as
 * Home, Inbox and Settings.
 */
export type VisibleApps = readonly (AppSlug | UnmigratedSlug)[] | "unavailable";

/**
 * Whether a User who sees the gated entries `visible` sees `entry`, an App
 * or an Unmigrated Application: any that isn't gated, and a gated one among
 * `visible`. The Shell's sidebar and an Isolated App's gate both by it.
 */
export function isVisible(
  entry: App | UnmigratedApplication,
  visible: VisibleApps,
): boolean {
  if (!("gated" in entry && entry.gated)) return true;
  return visible !== "unavailable" && visible.includes(entry.slug);
}
