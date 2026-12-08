import { createContext } from "react-router";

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
}

/** What My Information shows of the User. */
export interface Me {
  name: string;
  email: string;
}

export interface SettingsData {
  /** The User's name and email. */
  me(): Promise<Me>;
}

/**
 * Settings' reads and writes for one request, as its User: the only way
 * its loaders and actions reach data (`@poc/db`'s README).
 */
export function createSettingsData({ user }: SettingsDeps): SettingsData {
  return {
    async me() {
      return { name: user.name, email: user.email };
    },
  };
}

/** The request's {@link SettingsData}, which the root middleware sets. */
export const settingsDataContext = createContext<SettingsData>();
