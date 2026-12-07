import { notifyingApps } from "@poc/chrome/apps";

/**
 * What the Inbox shows, as its address's search params hold it, so a
 * reload or a Shell URL keeps it: the App chosen (`?app=`, none for All
 * Apps), whether only unread ones (`?unread=true`), and the page (`?page=`,
 * from 1).
 */
export type Folder = { app?: string; unread: boolean; page: number };

/** The folder the address's search params name; anything unknown is left out. */
export function folderFrom(search: URLSearchParams): Folder {
  const app = search.get("app") ?? undefined;
  const page = Number(search.get("page"));
  return {
    app: notifyingApps.some(({ slug }) => slug === app) ? app : undefined,
    unread: search.get("unread") === "true",
    page: Number.isInteger(page) && page >= 1 ? page : 1,
  };
}

/** The address of `folder` at `pathname`, leaving out what's as it is by default. */
export function folderHref(pathname: string, folder: Folder) {
  const params = new URLSearchParams();
  if (folder.app) params.set("app", folder.app);
  if (folder.unread) params.set("unread", "true");
  if (folder.page > 1) params.set("page", String(folder.page));
  const query = params.toString();
  return query ? `${pathname}?${query}` : pathname;
}
