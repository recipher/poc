import {
  HomeIcon,
  IdentificationIcon,
  UsersIcon,
} from "@heroicons/react/20/solid";

/**
 * The apps the shell frames, in sidebar order. The shell serves each at `/<slug>`.
 * Icons are Heroicons' 20px solid set, drawn for the size the sidebar shows them at.
 */
export const apps = [
  { slug: "home", label: "Home", icon: HomeIcon },
  { slug: "worker", label: "Worker", icon: IdentificationIcon },
  { slug: "account", label: "Account", icon: UsersIcon },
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

/**
 * The shell's URL for a location inside an app: `/jobs/42?x=1` in the worker is
 * `/worker/jobs/42?x=1`, and the app's root is plain `/worker`.
 */
export function shellPath(
  slug: AppSlug,
  location: { path: string; search: string; hash: string },
) {
  const path = location.path === "/" ? "" : location.path;
  return `/${slug}${path}${location.search}${location.hash}`;
}
