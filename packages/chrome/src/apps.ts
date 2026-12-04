import {
  HomeIcon,
  IdentificationIcon,
  ShieldCheckIcon,
  UsersIcon,
} from "@heroicons/react/20/solid";

/**
 * The Apps, in sidebar order. The Shell serves each at `/<slug>`.
 * Icons are Heroicons' 20px solid set, drawn for the size the sidebar shows them at.
 */
export const apps = [
  { slug: "home", label: "Home", icon: HomeIcon },
  { slug: "worker", label: "Worker", icon: UsersIcon },
  { slug: "account", label: "Account", icon: IdentificationIcon },
  { slug: "admin", label: "Admin", icon: ShieldCheckIcon },
] as const;

export type App = (typeof apps)[number];
export type AppSlug = App["slug"];

export function findApp(slug: string | undefined): App | undefined {
  return apps.find((app) => app.slug === slug);
}
