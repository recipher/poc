"use client";

import type { VisibleApps } from "@poc/chrome/apps";
import type { NotificationsSettings } from "@poc/notifications";
import { createContext, useContext } from "react";

type Setup = {
  settings?: NotificationsSettings;
  shellOrigin?: string;
  /**
   * The gated Apps the effective User sees, as FGA says (ADR 0036), which
   * decide the App folders they have: `"unavailable"` when FGA didn't
   * answer, leaving none.
   */
  visibleApps: VisibleApps;
};

const SetupContext = createContext<Setup>({ visibleApps: "unavailable" });

export function InboxSetup({
  children,
  ...setup
}: Setup & { children: React.ReactNode }) {
  return <SetupContext value={setup}>{children}</SetupContext>;
}

// eslint-disable-next-line react-refresh/only-export-components -- kept with its provider; an edit here reloads the page rather than refreshing it.
export function useInboxSetup() {
  return useContext(SetupContext);
}
