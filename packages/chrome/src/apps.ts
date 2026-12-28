import {
  CalendarIcon,
  ClipboardDocumentCheckIcon,
  ClockIcon,
  Cog6ToothIcon,
  CurrencyDollarIcon,
  FolderArrowDownIcon,
  GlobeEuropeAfricaIcon,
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
 * Shell header (the Inbox, from the Notification bell; Settings, from the user
 * menu). An App that's `separated`
 * has a line between it and the entries above it. An App that `notifies`
 * has Notifications made about its records, so it's a folder in the Inbox.
 * An App with `tools` offers the Assistant Tools: the Shell asks it for them
 * at the start of each reply (ADR 0092), and one that serves none
 * counts as offering none.
 * An External App (Holidays, Entities, Time, Track, Files) is listed like any other: only the infra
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
    tools: true,
  },
  {
    slug: "time",
    label: "Time",
    icon: ClockIcon,
    gated: true,
    notifies: true,
    tools: true,
  },
  {
    slug: "account",
    label: "Account",
    icon: IdentificationIcon,
    gated: true,
    notifies: true,
    tools: true,
  },
  {
    slug: "files",
    label: "Files",
    icon: FolderArrowDownIcon,
    gated: true,
    notifies: true,
    tools: true,
  },
  {
    slug: "holidays",
    label: "Holidays",
    icon: GlobeEuropeAfricaIcon,
    separated: true,
    gated: true,
    notifies: true,
    tools: true,
  },
  {
    slug: "entities",
    label: "Legal Entities",
    icon: CalendarIcon,
    gated: true,
    notifies: true,
    tools: true,
  },
  {
    slug: "track",
    label: "Track",
    icon: ClipboardDocumentCheckIcon,
    gated: true,
    tools: true,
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
 * An Unmigrated Application (ADR 0041): one the navigation lists but the
 * Shell doesn't show, so choosing it leaves the Shell for its address. Its
 * entry holds only what's the same on every stage: infra declares its
 * address.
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
 * The Unmigrated Applications, each after the App its `after` names. Who
 * sees a gated one is `@poc/fga`'s to say. Adding one: "Adding an
 * Unmigrated Application" in `docs/development/apps.md`.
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

export type UnmigratedSlug = (typeof unmigratedApplications)[number]["slug"];

export type NotifyingApp = Extract<App, { notifies: true }>;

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
 * Novu keeps a Notification preference per workflow, so one per App. A
 * workflow nobody can turn off, such as `files-critical` or `access-given`, isn't here.
 * `@poc/inbox`'s `setUpNovu` makes them, and `InboxSubscriber` triggers them,
 * by its own constants: its `novu/setup.test.ts` checks they agree.
 */
export const notificationWorkflows = {
  worker: "worker-changed",
  account: "account-changed",
  holidays: "holidays-sync-finished",
  time: "time-off",
  files: "files-changed",
  entities: "entities-changed",
} as const satisfies Record<NotifyingAppSlug, string>;

/**
 * The Apps that offer the Assistant Tools, in sidebar order: those the
 * Shell asks for their Tools, and the only switch there is.
 */
export const toolApps: readonly AppSlug[] = apps
  .filter((app) => "tools" in app && app.tools)
  .map((app) => app.slug);

export function findApp(slug: string | undefined): App | undefined {
  return apps.find((app) => app.slug === slug);
}

/**
 * An App's name, as the navigation, its status pages and the Assistant show
 * it: its label, or `slug` itself for an App the registry doesn't list.
 */
export function appLabel(slug: string): string {
  return findApp(slug)?.label ?? slug;
}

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
