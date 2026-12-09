/**
 * How Access keeps an Administrator an Administrator when their email
 * changes (ADRs 0031, 0034): FGA knows a User by their email (ADR 0033), so
 * on Settings' `Email changed`, Access, the one App that writes
 * `platform:poc#administrator`, moves the tuple from the old email to the
 * new one: Read as its reader (`Fga`), Written as its writer (`FgaWriter`).
 */

import type { EmailChangedDetail } from "@poc/events";

import {
  administrator,
  higher,
  idempotent,
  type TupleClient,
} from "./tuples.server.ts";

/**
 * Moves `platform:poc#administrator` from `from` to `to`, if `from` is an
 * Administrator: one Write that adds the new and deletes the old, ignoring
 * a duplicate or a missing tuple. An email that isn't an Administrator's,
 * including one already moved, as when the Event is replayed, is left
 * alone. Asked at higher consistency, so a move just made is seen. What FGA
 * refuses throws, so the Event is retried.
 */
export async function moveAdministrator(
  client: TupleClient,
  { from, to }: Pick<EmailChangedDetail, "from" | "to">,
) {
  const old = administrator(from);
  const replacement = administrator(to);
  if (old.user === replacement.user) return;
  const { tuples } = await client.read(old, higher);
  if (tuples.length === 0) return;
  await client.write({ writes: [replacement], deletes: [old] }, idempotent);
}
