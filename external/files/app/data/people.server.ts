// Files' row for each person who has used it (ADR 0117): their Auth0 id,
// with their name and email now, so Files can reach someone after an Email
// change. A record of what someone did keeps their name and email as they
// were instead.
import type { Author } from "@poc/db";
import { type EmailChangedDetail, toEmailKey } from "@poc/events";
import { type Kysely, sql } from "kysely";

import type { DB } from "../../db/types.ts";
import { clearCachedLists } from "./cached-lists.server.ts";

/** `people.known_emails` with `emails` added, each held once. */
const knownWith = (...emails: string[]) =>
  sql<string[]>`array(
    select distinct unnest(people.known_emails || people.email || ${emails}::text[])
  )`;

/**
 * Keeps `user`'s row, as they use Files: adds it the first time, and
 * afterwards writes only when their name or email differs. A Session from
 * before an Email change, on another device, still carries the old email,
 * so the email the last change moved them from is never put back.
 */
export async function recordUse(db: Kysely<DB>, user: Author): Promise<void> {
  const { id, name } = user;
  const email = toEmailKey(user.email);
  const held = await db
    .selectFrom("people")
    .select(["name", "email", "previousEmail"])
    .where("id", "=", id)
    .executeTakeFirst();
  if (
    held &&
    held.name === name &&
    (held.email === email || held.previousEmail === email)
  ) {
    return;
  }
  await db
    .insertInto("people")
    .values({ id, name, email, knownEmails: [email] })
    .onConflict((oc) =>
      oc.column("id").doUpdateSet((eb) => ({
        name,
        knownEmails: knownWith(email),
        email: eb
          .case()
          .when("people.previousEmail", "=", email)
          .then(eb.ref("people.email"))
          .else(email)
          .end(),
      })),
    )
    .execute();
}

/**
 * Applies Settings' `Email changed`: moves the row of the person, if they
 * have used Files, to their new email, unless a later change already has,
 * keeps both as emails they've had, whichever came last, and clears the
 * cached lists of both.
 */
export async function receiveEmailChanged(
  db: Kysely<DB>,
  { userId, from, to, at }: EmailChangedDetail,
): Promise<void> {
  const changedAt = new Date(at);
  await db.transaction().execute(async (trx) => {
    await trx
      .updateTable("people")
      .set({ knownEmails: knownWith(toEmailKey(from), toEmailKey(to)) })
      .where("id", "=", userId)
      .execute();
    await trx
      .updateTable("people")
      .set({ email: to, previousEmail: from, emailChangedAt: changedAt })
      .where("id", "=", userId)
      .where((eb) =>
        eb.or([
          eb("emailChangedAt", "is", null),
          eb("emailChangedAt", "<", changedAt),
        ]),
      )
      .execute();
    await clearCachedLists(trx, [from, to]);
  });
}
