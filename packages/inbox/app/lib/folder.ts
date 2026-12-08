import { type App, canSee, notifyingApps } from "@poc/chrome/apps";

/**
 * The Apps whose folders a User with `roles` has, in sidebar order: those
 * Notifications come from that they can see, so only an Administrator has
 * Holidays'.
 */
export function appFoldersFor(roles: readonly string[]): readonly App[] {
  return notifyingApps.filter((app) => canSee(app, roles));
}

/**
 * What the Inbox shows, as its address's search params hold it, so a
 * reload or a Shell URL keeps it: Done (`?done=true`), or else the App
 * chosen (`?app=`, none for All Apps) and whether only unread ones
 * (`?unread=true`); and the page (`?page=`, from 1). Done holds every App's
 * and only read ones, so it has neither an App nor Unread.
 */
export type Folder = {
  done: boolean;
  app?: string;
  unread: boolean;
  page: number;
};

/**
 * The folder the address's search params name, among the App folders
 * `apps`; anything unknown is left out, an App without a folder included.
 */
export function folderFrom(
  search: URLSearchParams,
  apps: readonly App[],
): Folder {
  const page = Number(search.get("page"));
  const at = Number.isInteger(page) && page >= 1 ? page : 1;
  if (search.get("done") === "true") {
    return { done: true, unread: false, page: at };
  }
  const app = search.get("app") ?? undefined;
  return {
    done: false,
    app: apps.some(({ slug }) => slug === app) ? app : undefined,
    unread: search.get("unread") === "true",
    page: at,
  };
}

/** The address of `folder` at `pathname`, leaving out what's as it is by default. */
export function folderHref(pathname: string, folder: Folder) {
  const params = new URLSearchParams();
  if (folder.done) params.set("done", "true");
  else {
    if (folder.app) params.set("app", folder.app);
    if (folder.unread) params.set("unread", "true");
  }
  if (folder.page > 1) params.set("page", String(folder.page));
  const query = params.toString();
  return query ? `${pathname}?${query}` : pathname;
}
