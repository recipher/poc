import { type AppSlug, apps } from "@poc/chrome/apps";
import { Resource } from "sst";

/** Where each app is served: its own domain when deployed, its `poc.localhost` hostname in dev. */
export function appUrl(slug: AppSlug): string {
  switch (slug) {
    case "home":
      return Resource.Home.url;
    case "worker":
      return Resource.Worker.url;
    case "account":
      return Resource.Account.url;
    case "access":
      return Resource.Access.url;
    case "service":
      return Resource.Service.url;
    case "inbox":
      return Resource.Inbox.url;
  }
}

/** Every app's own URL: the origins that may frame the shell, and sign-in's `returnTo`s. */
export function appUrls(): Record<AppSlug, string> {
  return Object.fromEntries(
    apps.map((app) => [app.slug, appUrl(app.slug)]),
  ) as Record<AppSlug, string>;
}
