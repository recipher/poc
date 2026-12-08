import { createHash, randomBytes } from "node:crypto";

import { newId, type Result } from "@poc/db";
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
import { shellHref } from "@poc/frame/shell";
import type { NovuEnvironment } from "@poc/inbox/novu/api";
import { emailChangeConfirmation } from "@poc/inbox/novu/setup";
import { trigger } from "@poc/inbox/novu/trigger";
import type { Kysely } from "kysely";
import { createContext } from "react-router";
import { z } from "zod";

import type { DB } from "../../db/types";
import type { Authentication } from "../lib/authentication.server";
import { checkName } from "../lib/info-checks";
import type { ManagementClient } from "../lib/management-client.server";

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

/** What My Information shows of the User. */
export interface Me {
  name: string;
  email: string;
  /** The User's pending Email change, until it expires. */
  emailChange?: PendingEmailChange;
}

/** An Email change waiting for its link to be followed. */
export interface PendingEmailChange {
  newEmail: string;
  expiresAt: Date;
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

/** How recent a sign-in an Email change needs, in milliseconds. */
export const emailChangeSignInMs = 5 * 60 * 1000;

/** How long an Email change's link works, in milliseconds. */
export const emailChangeLifetimeMs = 24 * 60 * 60 * 1000;

/** Where the Email change's link goes: Settings' confirmation page. */
export const confirmEmailPath = "/info/confirm-email";

/** An email, as `Email changed` will carry it (`@poc/events`). */
const email = z.email();

/**
 * What's wrong with `newEmail` as the User's new email, if anything: it
 * isn't an email (`zod`'s, taken trimmed and lowercased, as `Email
 * changed` will carry it), or it's `ownEmail`. The browser's copy is
 * `app/lib/info-checks.ts`' `checkNewEmail`.
 */
export function newEmailRefusal(
  newEmail: string,
  ownEmail: string,
): "malformed" | "own" | undefined {
  const to = toEmailKey(newEmail);
  if (!email.safeParse(to).success) return "malformed";
  if (to === toEmailKey(ownEmail)) return "own";
  return undefined;
}

/** An expiry as the email says it: in UTC, which it names. */
const expiryFormat = new Intl.DateTimeFormat("en-GB", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "UTC",
});

/** The SHA-256 of a link's token, hex: all the database keeps of it. */
export function tokenHash(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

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
   */
  confirmEmailChange(
    token: string,
  ): Promise<Result<{ from: string; to: string }, EmailConfirmRefusal>>;
  /**
   * Puts `Session ended` on the Bus for the Session `sid`, once an Email
   * change has ended it with `endSession`, for Service to show it as
   * signed out (ADR 0037). Best-effort and without the outbox: a failure
   * is only logged, and it never rejects. It's sent under the Shell's
   * `source`, which only Service hears.
   */
  sessionEnded(sid: string): Promise<void>;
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

  return {
    impersonating,
    emailChangeOff,

    async me() {
      const pending = await db
        .selectFrom("emailChanges")
        .select(["newEmail", "expiresAt"])
        .where("userId", "=", user.id)
        .where("state", "=", "pending")
        .where("expiresAt", ">", now())
        .executeTakeFirst();
      return {
        name: user.name,
        email: user.email,
        ...(pending && { emailChange: pending }),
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
      const refusal = newEmailRefusal(newEmail, user.email);
      if (refusal) return { ok: false, failure: refusal };
      const to = toEmailKey(newEmail);
      if (!management || !novu || !shellUrl) {
        return { ok: false, failure: "notSetUp" };
      }
      const others = await management.findUsersByEmail(to);
      if (others.some(({ user_id }) => user_id !== user.id)) {
        return { ok: false, failure: "inUse" };
      }

      const id = newId();
      const token = randomBytes(32).toString("base64url");
      const expiresAt = new Date(at.getTime() + emailChangeLifetimeMs);
      const link = shellHref(shellUrl, "settings", {
        path: confirmEmailPath,
        search: `?${new URLSearchParams({ token })}`,
        hash: "",
      });
      // The link goes out inside the transaction, so a failed email leaves
      // the pending change as it was. Two at once can't both be pending:
      // the second fails on the database's one-pending index.
      await db.transaction().execute(async (trx) => {
        await trx
          .updateTable("emailChanges")
          .set({ state: "replaced" })
          .where("userId", "=", user.id)
          .where("state", "=", "pending")
          .execute();
        await trx
          .insertInto("emailChanges")
          .values({
            id,
            userId: user.id,
            oldEmail: user.email,
            newEmail: to,
            tokenHash: tokenHash(token),
            createdAt: at,
            expiresAt,
            state: "pending",
          })
          .execute();
        await trigger(novu, {
          workflow: emailChangeConfirmation,
          to,
          // Not the change's bare id: `Email changed` carries that, and the
          // Inbox emails the old address under it, which Novu would ignore
          // as a repeat of this.
          transactionId: `${id}:${to}`,
          payload: {
            link,
            expiresAt: `${expiryFormat.format(expiresAt)} UTC`,
          },
        });
      });
      return { ok: true, value: { newEmail: to, expiresAt } };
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
      if (confirmed.ok && publisher) await drainAfterWrite(db, publisher);
      return confirmed;
    },

    async sessionEnded(sid) {
      if (publisher) await announceSessionEnded(publisher, { now })(sid);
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
