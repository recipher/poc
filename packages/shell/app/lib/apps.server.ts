import { Resource } from "sst";

import { type AppSlug, apps } from "./apps";

/** Where each app is served: its own domain when deployed, its `poc.localhost` hostname in dev. */
export function appUrl(slug: AppSlug): string {
  switch (slug) {
    case "home":
      return Resource.Home.url;
    case "worker":
      return Resource.Worker.url;
    case "account":
      return Resource.Account.url;
  }
}

/**
 * Every app's own URL, for leaving a bridge for another app's bridge: framed
 * by the worker's bridge, the Account link goes to the account app itself.
 */
export function appUrls(): Record<AppSlug, string> {
  return Object.fromEntries(
    apps.map((app) => [app.slug, appUrl(app.slug)]),
  ) as Record<AppSlug, string>;
}
