import type { PageViewVia } from "@poc/events";

import type { SessionStatus } from "../data/session-status.ts";

/** How each `via` reads on the Trail. */
export const viaLabels: Record<PageViewVia, string> = {
  open: "Opened",
  bridge: "Own URL",
  navigation: "Navigation",
  link: "Link",
  history: "Back/forward",
  app: "In App",
};

/** A `via` as the Trail shows it: its label, or itself if it's new. */
export function viaLabel(via: string): string {
  return (viaLabels as Record<string, string>)[via] ?? via;
}

/** How each Session status reads on the Trail. */
export const statusLabels: Record<SessionStatus, string> = {
  live: "Live",
  "signed-out": "Signed out",
  expired: "Expired",
};

/** The shortest gap between two Page views that the Trail marks. */
export const gapMinutes = 10;

/**
 * The whole minutes between two Page views' times when it's at least
 * {@link gapMinutes}, so marked as a gap on the Trail, or undefined.
 */
export function gapBetween(earlier: Date, later: Date): number | undefined {
  const minutes = Math.floor((later.getTime() - earlier.getTime()) / 60_000);
  return minutes >= gapMinutes ? minutes : undefined;
}

/**
 * A Session's lanes, one per browser tab: each tab id in `pageViews` (in
 * time order) with its label, Tab 1, Tab 2 and so on, in order of first use.
 */
export function lanes(
  pageViews: readonly { tab: string }[],
): { tab: string; label: string }[] {
  return [...new Set(pageViews.map((view) => view.tab))].map((tab, index) => ({
    tab,
    label: `Tab ${index + 1}`,
  }));
}
