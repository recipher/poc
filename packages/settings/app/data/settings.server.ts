import type { Result } from "@poc/db";
import type { Kysely } from "kysely";
import { createContext } from "react-router";

import type { DB } from "../../db/types";
import type { Authentication } from "../lib/authentication.server";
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
 * User: the Impersonated User during an Impersonation (ADR 0015), when
 * `impersonating` is true. `db` is Settings' own database (ADR 0010),
 * `authentication` Auth0's Authentication API, and `now` the clock.
 */
export interface SettingsDeps {
  user: SettingsUser;
  db: Kysely<DB>;
  authentication: Authentication;
  now: () => Date;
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

/** What the Password tab shows. */
export interface PasswordLink {
  /** Where the link goes: the User's email. */
  email: string;
  /** How long until the User may ask again: 0 if they may now. */
  waitSeconds: number;
  /** Whether it's an Impersonation, when no link may be asked for. */
  impersonating: boolean;
}

/** Why a password link wasn't sent. */
export type PasswordLinkRefusal = "impersonating" | "tooSoon";

/** How long a User waits between password links, in seconds. */
export const passwordLinkWaitSeconds = 60;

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
  /** The Password tab: where the link would go, and how long to wait. */
  passwordLink(): Promise<PasswordLink>;
  /**
   * Asks Auth0 to email the User its link to set a new password, at most
   * once every {@link passwordLinkWaitSeconds}, across servers. Refused
   * during an Impersonation. Throws if Auth0 fails, and then the wait
   * doesn't start.
   */
  sendPasswordLink(): Promise<
    Result<{ waitSeconds: number }, PasswordLinkRefusal>
  >;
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
  db,
  authentication,
  now,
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

    async passwordLink() {
      const last = await db
        .selectFrom("passwordLinks")
        .select("requestedAt")
        .where("userId", "=", user.id)
        .executeTakeFirst();
      const waited = last
        ? (now().getTime() - last.requestedAt.getTime()) / 1000
        : Infinity;
      return {
        email: user.email,
        waitSeconds: Math.max(0, Math.ceil(passwordLinkWaitSeconds - waited)),
        impersonating,
      };
    },

    async sendPasswordLink() {
      if (impersonating) return { ok: false, failure: "impersonating" };
      const at = now();
      const earliest = new Date(at.getTime() - passwordLinkWaitSeconds * 1000);
      // Records the request only if the last was long enough ago, holding
      // the User's row until Auth0 answers, so a request on another server
      // waits and then finds it too soon. If Auth0 fails, it rolls back,
      // so the User can ask again at once.
      return db.transaction().execute(async (trx) => {
        const recorded = await trx
          .insertInto("passwordLinks")
          .values({ userId: user.id, requestedAt: at })
          .onConflict((oc) =>
            oc
              .column("userId")
              .doUpdateSet({ requestedAt: at })
              .where("passwordLinks.requestedAt", "<=", earliest),
          )
          .returning("userId")
          .executeTakeFirst();
        if (!recorded) return { ok: false, failure: "tooSoon" } as const;
        await authentication.sendPasswordEmail(user.email);
        return {
          ok: true,
          value: { waitSeconds: passwordLinkWaitSeconds },
        } as const;
      });
    },
  };
}

/** The request's {@link SettingsData}, which the root middleware sets. */
export const settingsDataContext = createContext<SettingsData>();
