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

export interface SettingsUser {
  id: string;
  name: string;
  email: string;
}

export interface SettingsDeps {
  user: SettingsUser;
  db: Kysely<DB>;
  authentication: Authentication;
  now: () => Date;
  /** True during Impersonation (ADR 0015), blocking sign-in changes. */
  impersonating?: boolean;
  management?: ManagementClient;
  /** Defaults to true (ADR 0031). */
  sharesDevTenant?: boolean;
  novu?: NovuEnvironment;
  /** Defaults to false (ADR 0032). */
  sendsEmail?: boolean;
  connectionsSetup?: ConnectionsSetup;
  shellUrl?: string;
  /** Without a publisher, `Email changed` waits in the outbox for the sweep. */
  publisher?: Publisher<EmailChangedEvent | SessionEndedEvent>;
}

export interface ConnectionsSetup {
  gateway: string;
  externalAgents: { clientId: string; name: string }[];
}

export interface ConnectedAgent {
  clientId: string;
  /** Absent if not in the approved External agents list. */
  name?: string;
}

export type ConnectionsRefusal = "notAvailable" | "impersonating";

export interface Me {
  name: string;
  email: string;
  emailChange?: PendingEmailChange;
}

/** Why Email change is off on a stage (ADR 0031, ADR 0032). */
export type EmailChangeOff = "devTenant" | "noEmail";

export type EmailChangeRefusal =
  | EmailChangeOff
  | "impersonating"
  | "signInAgain"
  | "malformed"
  | "own"
  | "inUse"
  | "notSetUp";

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

export type EmailLinkRefusal = Exclude<
  EmailConfirmRefusal,
  "notSetUp" | "inUse"
>;

type EmailChangeState = "pending" | "confirmed" | "cancelled" | "replaced";

export interface EmailChangeToConfirm {
  oldEmail: string;
  newEmail: string;
}

export interface ConfirmedEmailChange {
  from: string;
  to: string;
  /** Set when ending Connections failed after the email change committed. */
  connectionsLeft?: true;
}

/** How recent a sign-in an Email change needs, in milliseconds. */
export const emailChangeSignInMs = 5 * 60 * 1000;

export type RenameRefusal = "impersonating" | "empty" | "notSetUp";

export interface PasswordLink {
  email: string;
  waitSeconds: number;
  impersonating: boolean;
}

export type PasswordLinkRefusal = "impersonating" | "tooSoon";

/** How long a User waits between password links, in seconds. */
export const passwordLinkWaitSeconds = 60;

export interface SettingsData {
  impersonating: boolean;
  me(): Promise<Me>;
  rename(name: string): Promise<Result<void, RenameRefusal>>;
  passwordLink(): Promise<PasswordLink>;
  sendPasswordLink(): Promise<
    Result<{ waitSeconds: number }, PasswordLinkRefusal>
  >;
  emailChangeOff: EmailChangeOff | undefined;
  startEmailChange(
    newEmail: string,
    options: { authTime: Date | undefined },
  ): Promise<Result<PendingEmailChange, EmailChangeRefusal>>;
  cancelEmailChange(): Promise<Result<void, "impersonating">>;
  emailChangeToConfirm(
    token: string,
  ): Promise<Result<EmailChangeToConfirm, EmailLinkRefusal>>;
  /**
   * Confirms the Email change (ADR 0031) and ends Connections on gateway
   * stages (ADR 0102). Ending the User's Session is the caller's responsibility.
   */
  confirmEmailChange(
    token: string,
  ): Promise<Result<ConfirmedEmailChange, EmailConfirmRefusal>>;
  /**
   * Best-effort `Session ended` without the outbox, sent under the Shell's
   * source so Service marks the Session signed out (ADR 0037).
   */
  sessionEnded(sid: string): Promise<void>;
  /** Lists connected External agents (ADR 0102). */
  connections(): Promise<
    Result<{ gateway: string; agents: ConnectedAgent[] }, ConnectionsRefusal>
  >;
  disconnect(clientId: string): Promise<Result<void, ConnectionsRefusal>>;
}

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

export const settingsDataContext = createContext<SettingsData>();
