"use client";

import type { NotificationsSettings } from "@poc/notifications";
import { createContext, useContext } from "react";

type Setup = {
  /** What opens the User's Notifications: none without Novu or an email. */
  settings?: NotificationsSettings;
  /** The Shell's origin: none in Isolation, so rows can't be opened. */
  shellOrigin?: string;
};

const SetupContext = createContext<Setup>({});

/**
 * Gives the pages below the root layout what it made on the server: the
 * effective User's Notifications settings, and the Shell's origin.
 */
export function InboxSetup({
  children,
  ...setup
}: Setup & { children: React.ReactNode }) {
  return <SetupContext value={setup}>{children}</SetupContext>;
}

/** What {@link InboxSetup} gives. */
// eslint-disable-next-line react-refresh/only-export-components -- kept with its provider; an edit here reloads the page rather than refreshing it.
export function useInboxSetup() {
  return useContext(SetupContext);
}
