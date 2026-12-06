/**
 * The query parameter a bridge adds to the shell's URL to tell the shell it's
 * framed by an app's bridge rather than loaded at the top level.
 */
export const shellParam = "_shell";

/**
 * Whether the shell is framed by a bridge. A marked URL loaded at the top level
 * (a pasted link, say) isn't: browsers send `Sec-Fetch-Dest: document` for it.
 */
export function isBridged(request: Request): boolean {
  return (
    new URL(request.url).searchParams.get(shellParam) === "bridge" &&
    request.headers.get("Sec-Fetch-Dest") !== "document"
  );
}

/** `search` without the bridge marker, e.g. to pass on to a framed app. */
export function withoutShellParam(search: string): string {
  const params = new URLSearchParams(search);
  params.delete(shellParam);
  const rest = params.toString();
  return rest ? `?${rest}` : "";
}

/** `search` with the bridge marker, to keep a bridged shell marked. */
export function withShellParam(search: string): string {
  const params = new URLSearchParams(search);
  params.set(shellParam, "bridge");
  return `?${params}`;
}

/** A Location in an App, as a Location report gives it. */
export interface AppLocation {
  path: string;
  search: string;
  hash: string;
}

/**
 * The Shell's path for a Location in the App at `slug`: `/jobs/42?x=1` in
 * Worker is `/worker/jobs/42?x=1`, and the App's root is plain `/worker`.
 */
export function shellPath(slug: string, location: AppLocation): string {
  const path = location.path === "/" ? "" : location.path;
  return `/${slug}${path}${location.search}${location.hash}`;
}

/**
 * The Shell URL for a Location in the App at `slug`, on the Shell at
 * `shellOrigin`: where a link to another App's Location points.
 */
export function shellHref(
  shellOrigin: string,
  slug: string,
  location: AppLocation,
): string {
  return shellOrigin + shellPath(slug, location);
}

/**
 * The Own URL, on the App at `appUrl`, for a Shell URL's Location in the App
 * at `slug`: `/worker/jobs/42?x=1` is `<workerUrl>/jobs/42?x=1`. Undoes
 * {@link shellPath}, and drops a Bridged Shell's marker, so it's what a
 * Bridged Shell's Bridge shows in the top window's address bar.
 */
export function ownHref(
  appUrl: string,
  slug: string,
  shellLocation: Pick<Location, "pathname" | "search" | "hash">,
): string {
  const path = shellLocation.pathname.slice(`/${slug}`.length) || "/";
  const search = withoutShellParam(shellLocation.search);
  return new URL(path + search + shellLocation.hash, appUrl).href;
}
