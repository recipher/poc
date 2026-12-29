import type { PageViewVia } from "@poc/events";

import type { SessionStatus } from "../data/session-status.ts";

export const viaLabels: Record<PageViewVia, string> = {
  open: "Opened",
  bridge: "Own URL",
  navigation: "Navigation",
  link: "Link",
  history: "Back/forward",
  app: "In App",
};

export function viaLabel(via: string): string {
  return (viaLabels as Record<string, string>)[via] ?? via;
}

export const statusLabels: Record<SessionStatus, string> = {
  live: "Live",
  "signed-out": "Signed out",
  expired: "Expired",
};

export const gapMinutes = 10;

export function gapBetween(earlier: Date, later: Date): number | undefined {
  const minutes = Math.floor((later.getTime() - earlier.getTime()) / 60_000);
  return minutes >= gapMinutes ? minutes : undefined;
}

export function lanes(
  pageViews: readonly { tab: string }[],
): { tab: string; label: string }[] {
  return [...new Set(pageViews.map((view) => view.tab))].map((tab, index) => ({
    tab,
    label: `Tab ${index + 1}`,
  }));
}
