import { type AppSlug, apps } from "@poc/chrome/apps";
import { Resource } from "sst";

/**
 * Where each app is served: its own domain when deployed, its `poc.localhost`
 * hostname in dev. An External App's is computed from the stage's domain
 * (ADR 0023), so there's none on a deployed stage without one: the Shell
 * can't show it there (ADR 0003).
 */
export function appUrl(slug: AppSlug): string | undefined {
  switch (slug) {
    case "home":
      return Resource.Home.url;
    case "worker":
      return Resource.Worker.url;
    case "account":
      return Resource.Account.url;
    case "holidays":
      return Resource.Holidays.url || undefined;
    case "access":
      return Resource.Access.url;
    case "service":
      return Resource.Service.url;
    case "inbox":
      return Resource.Inbox.url;
    case "settings":
      return Resource.Settings.url;
  }
}

/**
 * Every app's own URL, leaving out any without one: the origins that may
 * frame the shell, and sign-in's `returnTo`s.
 */
export function appUrls(): Partial<Record<AppSlug, string>> {
  return Object.fromEntries(
    apps.flatMap((app) => {
      const url = appUrl(app.slug);
      return url ? [[app.slug, url]] : [];
    }),
  );
}

/** An Unmigrated Application's link: infra's `Linkable`, named after it. */
type UnmigratedLink = () => { url?: string };

/**
 * Each Unmigrated Application's link, by its slug. Its `url` is the
 * application's address on this stage, unset on a stage without one. None
 * yet: adding one is mapping its slug to its `Resource`, as
 * `payroll: () => Resource.Payroll`, read when asked, so a stage the link
 * isn't on never touches it.
 */
const unmigratedLinks: Record<string, UnmigratedLink> = {};

/**
 * The address of each Unmigrated Application that has one on this stage,
 * by its slug, from its link's `url`: the sidebar lists only these.
 */
export function unmigratedHrefs(
  links: Record<string, UnmigratedLink> = unmigratedLinks,
): Record<string, string> {
  return Object.fromEntries(
    Object.entries(links).flatMap(([slug, link]) => {
      const { url } = link();
      return url ? [[slug, url]] : [];
    }),
  );
}
