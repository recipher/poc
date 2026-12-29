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

export interface PendingEmailChange {
  newEmail: string;
  expiresAt: Date;
  /** Who asked for it from a Worker or Account (ADR 0042), when not the User themselves. */
  askedBy?: Author;
}

/** How long an Email change's link works, in milliseconds. */
export const emailChangeLifetimeMs = 24 * 60 * 60 * 1000;

export const confirmEmailPath = "/info/confirm-email";

const email = z.email();

/** Server authority; browser mirror is `checkNewEmail` in `app/lib/info-checks.ts`. */
export function newEmailRefusal(
  newEmail: string,
  ownEmail: string,
): "malformed" | "own" | undefined {
  const to = toEmailKey(newEmail);
  if (!email.safeParse(to).success) return "malformed";
  if (to === toEmailKey(ownEmail)) return "own";
  return undefined;
}

const expiryFormat = new Intl.DateTimeFormat("en-GB", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "UTC",
});

/** The SHA-256 of a link's token, hex: all the database keeps of it. */
export function tokenHash(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export interface EmailChangeStartDeps {
  db: Kysely<DB>;
  management: ManagementClient;
  novu: NovuEnvironment;
  shellUrl: string;
  now: () => Date;
}

export interface EmailChangeUser {
  id: string;
  email: string;
}

export type EmailChangeStartRefusal = "malformed" | "own" | "inUse";

/**
 * Who asked for an Email change from a Worker or Account (ADR 0042), and the
 * `Email change requested` id so a duplicate start fails on the primary key.
 */
export interface EmailChangeAsked {
  id?: string;
  askedBy?: Author;
}

/**
 * Starts a 24-hour Email change (ADR 0031, ADR 0042). Callers are responsible
 * for checking who may start one (Impersonation, recent sign-in, stage).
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
