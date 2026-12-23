import type { Result } from "@poc/db";
import {
  type EmailChangedEvent,
  type SessionEndedEvent,
  settingsDetailTypes,
  settingsSource,
  toEmailKey,
} from "@poc/events";
import {
  addToOutbox,
  announceSessionEnded,
  drainAfterWrite,
  type Publisher,
} from "@poc/events/server";
import {
  connectionsOf,
  endConnection,
  endConnections,
} from "@poc/gateway/connections";
import type { NovuEnvironment } from "@poc/inbox/novu/api";
import type { Kysely } from "kysely";
import { createContext } from "react-router";

import type { DB } from "../../db/types";
import type { Authentication } from "../lib/authentication.server";
import { checkName } from "../lib/info-checks";
import type { ManagementClient } from "../lib/management-client.server";
import {
  newEmailRefusal,
  type PendingEmailChange,
  startEmailChangeFor,
  tokenHash,
} from "./email-change.server";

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
  /**
   * Whether the stage signs in with the shared dev tenant, where the Email
   * change is off (ADR 0031): true unless told otherwise.
   */
  sharesDevTenant?: boolean;
  /** The `Novu` environment, which emails the Email change's link. */
  novu?: NovuEnvironment;
  /**
   * Whether the stage's Novu sends email (the `Novu` link's `email`), which
   * the Email change's link needs: false unless told otherwise.
   */
  sendsEmail?: boolean;
  /** What Connections need, on a stage with the gateway. */
  connectionsSetup?: ConnectionsSetup;
  /** The Shell's URL, where the Email change's link goes. */
  shellUrl?: string;
  /**
   * Where `Email changed` is published once its write commits, and
   * `Session ended` once an Email change has ended the Session. Without
   * one, `Email changed` waits in the outbox for the sweep, and `Session
   * ended` isn't sent.
   */
  publisher?: Publisher<EmailChangedEvent | SessionEndedEvent>;
}

/**
 * What Connections need of the stage, the `Connections` link: the gateway's
 * address, which a User enters in an External agent, and the approved
 * External agents, by the client ids Auth0 gave them.
 */
export interface ConnectionsSetup {
  gateway: string;
  externalAgents: { clientId: string; name: string }[];
}

/** An External agent the User has connected. */
export interface ConnectedAgent {
  clientId: string;
  /** Unless it isn't one of the approved. */
  name?: string;
}

/**
 * Why Connections can't be listed or ended: on a stage without the gateway,
 * or during an Impersonation.
 */
export type ConnectionsRefusal = "notAvailable" | "impersonating";

/** What My Information shows of the User. */
export interface Me {
  name: string;
  email: string;
  /** The User's pending Email change, until it expires. */
  emailChange?: PendingEmailChange;
}

/**
 * Why the Email change is off on a stage: it shares the dev tenant (ADR
 * 0031), or it doesn't send email, which the link needs (ADR 0032).
 */
export type EmailChangeOff = "devTenant" | "noEmail";

/**
 * Why an Email change wasn't started: on a stage that shares the dev
 * tenant; on one that doesn't send email; during an Impersonation; for a sign-in over 5 minutes old (or of
 * unknown age), so the User signs in again first; for a malformed email; for
 * the User's own; for one another User has; or without Auth0, Novu or the
 * Shell's URL to send the link with.
 */
export type EmailChangeRefusal =
  | EmailChangeOff
  | "impersonating"
  | "signInAgain"
  | "malformed"
  | "own"
  | "inUse"
  | "notSetUp";

/**
 * Why an Email change's link can't be confirmed: on a stage that shares the
 * dev tenant; during an Impersonation; without Auth0 to change it in; for a
 * link that's expired, replaced by a newer change, cancelled or already
 * confirmed; for one Settings doesn't know (`unknown`, a mangled link,
 * say); for another User's (`notYours`, which tells nobody whose it is, or
 * anything else of it); or for an email another User has taken since the
 * link was sent.
 */
export type EmailConfirmRefusal =
  | "devTenant"
  | "impersonating"
  | "notSetUp"
  | "expired"
  | "replaced"
  | "cancelled"
  | "confirmed"
  | "unknown"
  | "notYours"
  | "inUse";

/**
 * Why an Email change's link can't be confirmed, as its page says before
 * the User clicks: all but what only confirming checks.
 */
export type EmailLinkRefusal = Exclude<
  EmailConfirmRefusal,
  "notSetUp" | "inUse"
>;

/** Where an Email change is: `email_changes.state`. */
type EmailChangeState = "pending" | "confirmed" | "cancelled" | "replaced";

/** An Email change waiting to be confirmed: from and to which email. */
export interface EmailChangeToConfirm {
  /** The email as the User's Session had it when they started the change. */
  oldEmail: string;
  newEmail: string;
}

/** A confirmed Email change: the emails, from and to. */
export interface ConfirmedEmailChange {
  from: string;
  to: string;
  /** Whether the User's Connections couldn't be ended, so may be in place. */
  connectionsLeft?: true;
}

/** How recent a sign-in an Email change needs, in milliseconds. */
export const emailChangeSignInMs = 5 * 60 * 1000;

/**
 * Why a name wasn't saved: during an Impersonation; for an empty or
 * whitespace-only name (`app/lib/info-checks.ts`' `checkName`, the form's
 * own check); or without Auth0 to save it in.
 */
export type RenameRefusal = "impersonating" | "empty" | "notSetUp";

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
  /**
   * Sets the User's name in Auth0, trimmed. Refused as {@link
   * RenameRefusal} says. Throws if Auth0 fails, and then the name stays as
   * it was.
   */
  rename(name: string): Promise<Result<void, RenameRefusal>>;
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
  /**
   * Why the Email change is off on this stage, or undefined where it's
   * offered: off on a stage that shares the dev tenant (ADR 0031), and on
   * one that doesn't send email.
   */
  emailChangeOff: EmailChangeOff | undefined;
  /**
   * Starts an Email change to `newEmail` (ADR 0031): keeps it pending for
   * 24 hours, replacing any pending one, and emails the new address a link
   * to confirm it, whatever its Notification preferences. Nothing else
   * changes until the link is followed. `authTime` is when the User last
   * signed in. Refused for the reasons {@link EmailChangeRefusal} gives, in
   * its order. Throws if Auth0 or Novu fails, and then nothing changes.
   */
  startEmailChange(
    newEmail: string,
    options: { authTime: Date | undefined },
  ): Promise<Result<PendingEmailChange, EmailChangeRefusal>>;
  /** Cancels the User's pending Email change, if any. */
  cancelEmailChange(): Promise<Result<void, "impersonating">>;
  /**
   * The User's Email change that the link with `token` confirms, while it
   * can be: refused as {@link EmailConfirmRefusal} says, but for `notSetUp`
   * and `inUse`, which only confirming checks.
   */
  emailChangeToConfirm(
    token: string,
  ): Promise<Result<EmailChangeToConfirm, EmailLinkRefusal>>;
  /**
   * Confirms the User's Email change by its link's `token` (ADR 0031):
   * checks again that no other User has the new email, sets it as the
   * User's Auth0 `email`, verified and with no verification email, then,
   * in one transaction, marks the change confirmed and writes `Email
   * changed` to the outbox, and publishes it. The change stays locked
   * throughout, so cancelling, replacing or confirming it meanwhile waits
   * for it, and Auth0 never changes without `Email changed`. A retry after
   * a failed commit finds Auth0 already changed, and commits. Answers with the emails, from
   * and to, trimmed and lowercased; refused as {@link EmailConfirmRefusal}
   * says. Throws if Auth0 fails, and then the change stays pending. Ending
   * the User's Session is the caller's.
   *
   * Then, on a stage with the gateway, it ends the User's Connections,
   * whoever asked for the change, so none carries the old email (ADR 0102).
   * If it can't, or Auth0 stalls, the change stands: it logs why and answers
   * `connectionsLeft`.
   */
  confirmEmailChange(
    token: string,
  ): Promise<Result<ConfirmedEmailChange, EmailConfirmRefusal>>;
  /**
   * Puts `Session ended` on the Bus for the Session `sid`, once an Email
   * change has ended it with `endSession`, for Service to show it as
   * signed out (ADR 0037). Best-effort and without the outbox: a failure
   * is only logged, and it never rejects. It's sent under the Shell's
   * `source`, which only Service hears.
   */
  sessionEnded(sid: string): Promise<void>;
  /**
   * The External agents the User has connected (ADR 0102), and the address
   * to connect another with. Throws if Auth0 fails.
   */
  connections(): Promise<
    Result<{ gateway: string; agents: ConnectedAgent[] }, ConnectionsRefusal>
  >;
  /**
   * Ends the User's Connection to the External agent with `clientId`, if they
   * have one. Throws if Auth0 fails, when it may still be in place.
   */
  disconnect(clientId: string): Promise<Result<void, ConnectionsRefusal>>;
}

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
  sharesDevTenant = true,
  novu,
  sendsEmail = false,
  connectionsSetup,
  shellUrl,
  publisher,
}: SettingsDeps): SettingsData {
  const emailChangeOff: EmailChangeOff | undefined = sharesDevTenant
    ? "devTenant"
    : sendsEmail
      ? undefined
      : "noEmail";

  /**
   * The User's change that the link with `token` confirms, at `at`, or why
   * it can't be confirmed, read through `reader`. Another User's change is
   * `notYours`, and says nothing more of itself. `lock` holds the change's
   * row until `reader`'s transaction ends, so nothing moves it on from
   * pending meanwhile.
   */
  async function toConfirm(
    reader: Kysely<DB>,
    token: string,
    at: Date,
    { lock = false } = {},
  ): Promise<
    Result<{ id: string; oldEmail: string; newEmail: string }, EmailLinkRefusal>
  > {
    if (sharesDevTenant) return { ok: false, failure: "devTenant" };
    if (impersonating) return { ok: false, failure: "impersonating" };
    const query = reader
      .selectFrom("emailChanges")
      .select(["id", "userId", "oldEmail", "newEmail", "state", "expiresAt"])
      .where("tokenHash", "=", tokenHash(token));
    const change = await (lock ? query.forUpdate() : query).executeTakeFirst();
    if (!change) return { ok: false, failure: "unknown" };
    if (change.userId !== user.id) return { ok: false, failure: "notYours" };
    const state = change.state as EmailChangeState;
    if (state !== "pending") return { ok: false, failure: state };
    if (change.expiresAt <= at) return { ok: false, failure: "expired" };
    const { id, oldEmail, newEmail } = change;
    return { ok: true, value: { id, oldEmail, newEmail } };
  }

  /** Ends the User's Connections, answering whether any may be left. */
  async function endAllConnections(): Promise<{ connectionsLeft?: true }> {
    if (!connectionsSetup || !management) return {};
    try {
      await endConnections(management.call, {
        gateway: connectionsSetup.gateway,
        userSub: user.id,
      });
      return {};
    } catch (error) {
      console.error(
        "Couldn't end the User's Connections after an Email change",
        error,
      );
      return { connectionsLeft: true };
    }
  }

  /** The User's Connections as Auth0 has them now, or why not. */
  async function readConnections() {
    if (impersonating) return { ok: false, failure: "impersonating" } as const;
    if (!connectionsSetup || !management) {
      return { ok: false, failure: "notAvailable" } as const;
    }
    const { gateway, externalAgents } = connectionsSetup;
    const connections = await connectionsOf(management.call, {
      gateway,
      userSub: user.id,
    });
    return {
      ok: true,
      value: { gateway, externalAgents, connections, call: management.call },
    } as const;
  }

  return {
    impersonating,
    emailChangeOff,

    async me() {
      const pending = await db
        .selectFrom("emailChanges")
        .select(["newEmail", "expiresAt", "askedBy"])
        .where("userId", "=", user.id)
        .where("state", "=", "pending")
        .where("expiresAt", ">", now())
        .executeTakeFirst();
      if (!pending) return { name: user.name, email: user.email };
      const { newEmail, expiresAt, askedBy } = pending;
      return {
        name: user.name,
        email: user.email,
        emailChange: {
          newEmail,
          expiresAt,
          // Only someone else: the User needn't be told they asked.
          ...(askedBy && askedBy.id !== user.id && { askedBy }),
        },
      };
    },

    async startEmailChange(newEmail, { authTime }) {
      const at = now();
      if (emailChangeOff) return { ok: false, failure: emailChangeOff };
      if (impersonating) return { ok: false, failure: "impersonating" };
      if (
        !authTime ||
        at.getTime() - authTime.getTime() > emailChangeSignInMs
      ) {
        return { ok: false, failure: "signInAgain" };
      }
      // A malformed email and the User's own are refused before notSetUp,
      // and checked again by the shared part, which every start goes
      // through.
      const refusal = newEmailRefusal(newEmail, user.email);
      if (refusal) return { ok: false, failure: refusal };
      if (!management || !novu || !shellUrl) {
        return { ok: false, failure: "notSetUp" };
      }
      return startEmailChangeFor(
        { db, management, novu, shellUrl, now: () => at },
        user,
        newEmail,
      );
    },

    async cancelEmailChange() {
      if (impersonating) return { ok: false, failure: "impersonating" };
      await db
        .updateTable("emailChanges")
        .set({ state: "cancelled" })
        .where("userId", "=", user.id)
        .where("state", "=", "pending")
        .execute();
      return { ok: true, value: undefined };
    },

    async emailChangeToConfirm(token) {
      const found = await toConfirm(db, token, now());
      if (!found.ok) return found;
      const { oldEmail, newEmail } = found.value;
      return { ok: true, value: { oldEmail, newEmail } };
    },

    async confirmEmailChange(token) {
      const at = now();
      // The change's row stays locked from the check that it's pending,
      // through Auth0's update, until it's marked confirmed: cancelling or
      // replacing it meanwhile, or confirming it again, waits, then finds it
      // confirmed. Otherwise one could land between the check and the mark,
      // leaving Auth0 changed and nothing announced, so the User locked out
      // of what their old email keys.
      const confirmed = await db
        .transaction()
        .execute(
          async (
            trx,
          ): Promise<
            Result<{ from: string; to: string }, EmailConfirmRefusal>
          > => {
            const found = await toConfirm(trx, token, at, { lock: true });
            if (!found.ok) return found;
            if (!management) return { ok: false, failure: "notSetUp" };
            const { id, oldEmail, newEmail } = found.value;

            // Checked again: someone may have taken the address since the
            // link went. The User themselves already on it is a retry after
            // a failed commit, so Auth0 needn't change again.
            const holders = await management.findUsersByEmail(newEmail);
            if (holders.some(({ user_id }) => user_id !== user.id)) {
              return { ok: false, failure: "inUse" };
            }
            if (holders.length === 0) {
              await management.updateUser(user.id, {
                email: newEmail,
                email_verified: true,
                verify_email: false,
              });
            }

            const from = toEmailKey(oldEmail);
            await trx
              .updateTable("emailChanges")
              .set({ state: "confirmed" })
              .where("id", "=", id)
              .execute();
            await addToOutbox(trx, {
              source: settingsSource,
              detailType: settingsDetailTypes.emailChanged,
              detail: {
                id,
                userId: user.id,
                from,
                to: newEmail,
                at: at.toISOString(),
              },
            } satisfies EmailChangedEvent);
            return { ok: true, value: { from, to: newEmail } };
          },
        );
      if (!confirmed.ok) return confirmed;
      if (publisher) await drainAfterWrite(db, publisher);
      return {
        ok: true,
        value: { ...confirmed.value, ...(await endAllConnections()) },
      };
    },

    async sessionEnded(sid) {
      if (publisher) await announceSessionEnded(publisher, { now })(sid);
    },

    async connections() {
      const read = await readConnections();
      if (!read.ok) return read;
      const { gateway, externalAgents, connections } = read.value;
      const agents = connections.map(({ clientId }) => ({
        clientId,
        name: externalAgents.find((agent) => agent.clientId === clientId)?.name,
      }));
      return { ok: true, value: { gateway, agents } };
    },

    async disconnect(clientId) {
      // Found among the User's own, so nothing else can be asked for.
      const read = await readConnections();
      if (!read.ok) return read;
      const { connections, call } = read.value;
      const connection = connections.find((each) => each.clientId === clientId);
      if (connection) await endConnection(call, connection);
      return { ok: true, value: undefined };
    },

    async rename(name) {
      if (impersonating) return { ok: false, failure: "impersonating" };
      if (checkName({ name }).name) return { ok: false, failure: "empty" };
      if (!management) return { ok: false, failure: "notSetUp" };
      await management.updateUser(user.id, { name: name.trim() });
      return { ok: true, value: undefined };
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
