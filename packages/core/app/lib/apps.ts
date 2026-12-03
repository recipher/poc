import { HammerIcon, LayoutDashboardIcon, UserIcon } from "lucide-react";

/** The sub-apps Core frames, in sidebar order. Core serves each at `/<slug>`. */
export const apps = [
  { slug: "home", label: "Home", icon: LayoutDashboardIcon },
  { slug: "worker", label: "Worker", icon: HammerIcon },
  { slug: "account", label: "Account", icon: UserIcon },
] as const;

export type App = (typeof apps)[number];
export type AppSlug = App["slug"];

export function findApp(slug: string | undefined): App | undefined {
  return apps.find((app) => app.slug === slug);
}

/**
 * The iframe URL for a path inside an app: `/worker/jobs/42?x=1` frames
 * `<workerUrl>/jobs/42?x=1`.
 */
export function frameSrc(appUrl: string, splat: string, search: string) {
  return `${appUrl.replace(/\/+$/, "")}/${splat}${search}`;
}
