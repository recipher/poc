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

/**
 * `search` with `?archived` for a parameter that's only on or off, as an App writes
 * it. React Router's server, and so a sign-in on the way, makes it `?archived=`.
 */
function bare(search: string): string {
  return search.replace(/([?&][^=&]+)=(?=&|$)/g, "$1");
}

export function withoutShellParam(search: string): string {
  const params = new URLSearchParams(search);
  params.delete(shellParam);
  const rest = params.toString();
  return rest ? bare(`?${rest}`) : "";
}

export function withShellParam(search: string): string {
  const params = new URLSearchParams(search);
  params.set(shellParam, "bridge");
  return bare(`?${params}`);
}

export interface AppLocation {
  path: string;
  search: string;
  hash: string;
}

export function shellPath(slug: string, location: AppLocation): string {
  const path = location.path === "/" ? "" : location.path;
  return `/${slug}${path}${bare(location.search)}${location.hash}`;
}

export function shellHref(
  shellOrigin: string,
  slug: string,
  location: AppLocation,
): string {
  return shellOrigin + shellPath(slug, location);
}

export function ownHref(
  appUrl: string,
  slug: string,
  shellLocation: Pick<Location, "pathname" | "search" | "hash">,
): string {
  const path = shellLocation.pathname.slice(`/${slug}`.length) || "/";
  const search = withoutShellParam(shellLocation.search);
  return new URL(path + search + shellLocation.hash, appUrl).href;
}
