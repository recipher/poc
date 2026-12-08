import { createContext } from "react-router";

import {
  type ManagementClient,
  ManagementError,
} from "../lib/management-client.server";

/** The User Settings is for, as the Session has them. */
export interface SettingsUser {
  id: string;
  name: string;
  email: string;
}

/**
 * What Settings' data is built from, per request. `user` is the effective
 * User: the Impersonated User during an Impersonation (ADR 0015). Later
 * slices add what the writes need beside it (the Management API client,
 * the database and its outbox, a clock, the tenant flag).
 */
export interface SettingsDeps {
  user: SettingsUser;
  /**
   * Whether an Impersonation is running, so `user` is the Impersonated
   * User, whose sign-in an Impersonator may not change.
   */
  impersonating?: boolean;
  /** Settings' Management API client, `SettingsManagement`. */
  management?: ManagementClient;
}

/** What My Information shows of the User. */
export interface Me {
  name: string;
  email: string;
}

export interface SettingsData {
  /**
   * Whether an Impersonation is running, during which the Impersonated
   * User's sign-in (their name, email and password) can't be changed.
   */
  impersonating: boolean;
  /** The User's name and email. */
  me(): Promise<Me>;
  /** Sets the User's name in Auth0. */
  rename(name: string): Promise<Written>;
}

/**
 * Whether a write was made, or why it was refused, in words for the User.
 */
export type Written = { ok: true } | { ok: false; error: string };

/**
 * Settings' reads and writes for one request, as its User: the only way
 * its loaders and actions reach data (`@poc/db`'s README).
 */
export function createSettingsData({
  user,
  impersonating = false,
  management,
}: SettingsDeps): SettingsData {
  return {
    impersonating,

    async me() {
      return { name: user.name, email: user.email };
    },

    async rename(name) {
      if (impersonating) {
        return {
          ok: false,
          error: "You can't change the name of a User you're signed in as.",
        };
      }
      const trimmed = name.trim();
      if (!trimmed) return { ok: false, error: "Enter a name." };
      if (!management) {
        return { ok: false, error: "Changing your name isn't set up here." };
      }
      try {
        await management.updateUser(user.id, { name: trimmed });
      } catch (error) {
        if (!(error instanceof ManagementError)) throw error;
        return { ok: false, error: "Something went wrong. Try again." };
      }
      return { ok: true };
    },
  };
}

/** The request's {@link SettingsData}, which the root middleware sets. */
export const settingsDataContext = createContext<SettingsData>();
