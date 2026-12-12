import { findApp } from "@poc/chrome/apps";

/** This App's slug in the Shell, and its own entry in the navigation. */
export const slug = "access";

/** This App's name, as the navigation and its status pages show it. */
export const label = findApp(slug)?.label ?? slug;
