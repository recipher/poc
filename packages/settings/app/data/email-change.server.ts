import { createHash, randomBytes } from "node:crypto";

import { type Author, newId, type Result } from "@poc/db";
import { toEmailKey } from "@poc/events";
import { shellHref } from "@poc/frame/shell";
import type { NovuEnvironment } from "@poc/inbox/novu/api";
import {
  emailChangeConfirmation,
  emailChangeStarted,
} from "@poc/inbox/novu/setup";
import { trigger } from "@poc/inbox/novu/trigger";
import type { Kysely } from "kysely";
import { z } from "zod";

import type { DB } from "../../db/types";
import type { ManagementClient } from "../lib/management-client.server";

/** An Email change waiting for its link to be followed. */
export interface PendingEmailChange {
  newEmail: string;
  expiresAt: Date;
  /**
   * Who asked for it from a Worker or Account (ADR 0042), when it wasn't
   * the User themselves.
   */
  askedBy?: Author;
}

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
 * What starting an Email change needs, whoever starts it: Settings' own
 * database (ADR 0010), its Management API client, `SettingsManagement`, the
 * `Novu` environment that emails the link, the Shell's URL the link goes
 * to, and the clock.
 */
export interface EmailChangeStartDeps {
  db: Kysely<DB>;
  management: ManagementClient;
  novu: NovuEnvironment;
  shellUrl: string;
  now: () => Date;
}

/**
 * Whose Email change it is: their Auth0 `user_id` and their email now.
 * `settings.server.ts`' `SettingsUser` has both, but that module imports
 * this one.
 */
export interface EmailChangeUser {
  id: string;
  email: string;
}

/**
 * Why {@link startEmailChangeFor} didn't start an Email change: a malformed
 * email, the User's own, or one another User has.
 */
export type EmailChangeStartRefusal = "malformed" | "own" | "inUse";

/**
 * Who asked for an Email change for a User, from a Worker or Account (ADR
 * 0042), and the change's `id`: the id of the `Email change requested` it
 * answers, so a second start under it fails on the primary key and starts
 * nothing.
 */
export interface EmailChangeAsked {
  id?: string;
  askedBy?: Author;
}

/**
 * Starts an Email change to `newEmail` for the User with Auth0 `user_id`
 * `user.id`, whose email is now `user.email` (ADR 0031), whoever asks:
 * keeps it pending for 24 hours, replacing any pending one, and emails the
 * new address a link to confirm it, by Novu's critical workflow. Only the
 * User, signed in as themselves, can follow it. Refused as {@link
 * EmailChangeStartRefusal} says, in its order. Throws if Auth0 or Novu
 * fails, and then nothing changes. Who may start one (Impersonation,
 * a recent sign-in, the stage) is the caller's to check.
 *
 * Asked for by someone else (`asked.askedBy`, ADR 0042), it keeps who
 * asked, the link's email names them, and the old address is told who
 * asked, by the critical `email-change-started`. Given `asked.id`, the
 * change is kept under it, and a second start under the same id throws
 * and starts nothing.
 */
export async function startEmailChangeFor(
  { db, management, novu, shellUrl, now }: EmailChangeStartDeps,
  user: EmailChangeUser,
  newEmail: string,
  { id = newId(), askedBy }: EmailChangeAsked = {},
): Promise<Result<PendingEmailChange, EmailChangeStartRefusal>> {
  const at = now();
  const refusal = newEmailRefusal(newEmail, user.email);
  if (refusal) return { ok: false, failure: refusal };
  const to = toEmailKey(newEmail);
  const others = await management.findUsersByEmail(to);
  if (others.some(({ user_id }) => user_id !== user.id)) {
    return { ok: false, failure: "inUse" };
  }

  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(at.getTime() + emailChangeLifetimeMs);
  const expiry = `${expiryFormat.format(expiresAt)} UTC`;
  /** The asker, as the emails name them: by name, or email without one. */
  const asker = askedBy && (askedBy.name || askedBy.email);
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
        askedBy: askedBy ?? null,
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
        expiresAt: expiry,
        ...(asker && { askedBy: asker }),
      },
    });
    if (!asker) return;
    const from = toEmailKey(user.email);
    await trigger(novu, {
      workflow: emailChangeStarted,
      to: from,
      // As the link's, so a repeat is ignored, and apart from it.
      transactionId: `${id}:${from}`,
      payload: { askedBy: asker, newEmail: to, expiresAt: expiry },
    });
  });
  return { ok: true, value: { newEmail: to, expiresAt } };
}
