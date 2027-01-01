import {
  type App,
  isVisible,
  notifyingApps,
  type VisibleApps,
} from "@poc/chrome/apps";

export function appFoldersFor(visibleApps: VisibleApps): readonly App[] {
  return notifyingApps.filter((app) => isVisible(app, visibleApps));
}

export type Folder = {
  done: boolean;
  app?: string;
  unread: boolean;
  page: number;
};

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

/** The same for two Folders that show the same page of the same rows. */
export const folderKey = (folder: Folder) => folderHref("", folder);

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
