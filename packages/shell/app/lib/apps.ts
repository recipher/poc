import type { AppSlug } from "@poc/chrome/apps";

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
