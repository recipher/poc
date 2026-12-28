import {
  type AppSlug,
  apps,
  unmigratedApplications,
  type UnmigratedSlug,
} from "@poc/chrome/apps";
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
    case "entities":
      return Resource.Entities.url || undefined;
    case "time":
      return Resource.Time.url || undefined;
    case "track":
      return Resource.Track.url || undefined;
    case "files":
      return Resource.Files.url || undefined;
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
  return withUrls(apps.map(({ slug }) => [slug, appUrl(slug)]));
}

/** An Unmigrated Application's link: infra's `Linkable`, named after it. */
type UnmigratedLink = () => { url?: string };

/**
 * Each Unmigrated Application's link, by its slug. Its `url` is the
 * application's address on this stage, unset on a stage without one.
 * `Resource` is read only when `unmigratedHrefs` asks, not when this
 * module loads.
 */
const unmigratedLinks: Record<UnmigratedSlug, UnmigratedLink> = {
  payroll: () => Resource.Payroll,
};

/**
 * The address of each Unmigrated Application that has one on this stage,
 * by its slug, from its link's `url`: the sidebar lists only these.
 */
export function unmigratedHrefs(
  links: Record<UnmigratedSlug, UnmigratedLink> = unmigratedLinks,
): Partial<Record<UnmigratedSlug, string>> {
  return withUrls(
    unmigratedApplications.map(({ slug }) => [slug, links[slug]().url]),
  );
}

/** Each slug's URL, leaving out those with none. */
function withUrls<Slug extends string>(
  urls: readonly (readonly [Slug, string | undefined])[],
): Partial<Record<Slug, string>> {
  return Object.fromEntries(urls.filter(([, url]) => url)) as Partial<
    Record<Slug, string>
  >;
}
