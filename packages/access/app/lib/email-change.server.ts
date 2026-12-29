/**
 * How Access keeps an Administrator an Administrator when their email
 * changes (ADRs 0031, 0034): FGA knows a User by their email (ADR 0033), so
 * on Settings' `Email changed`, Access, the one App that writes
 * `platform:poc#administrator`, moves the tuple from the old email to the
 * new one: Read as its reader (`Fga`), Written as its writer (`FgaWriter`).
 */

import type { EmailChangedDetail } from "@poc/events";
import {
  administratorTuple,
  higherConsistency,
  ignoreConflicts,
  type TupleClients,
} from "@poc/fga";

/** Uses higher consistency so a just-applied move is visible; throws on FGA failure so the Event is retried. */
export async function moveAdministrator(
  { reader, writer }: TupleClients,
  { from, to }: Pick<EmailChangedDetail, "from" | "to">,
) {
  const old = administratorTuple(from);
  const replacement = administratorTuple(to);
  if (old.user === replacement.user) return;
  const { tuples } = await reader.read(old, higherConsistency);
  if (tuples.length === 0) return;
  await writer.write(
    { writes: [replacement], deletes: [old] },
    ignoreConflicts,
  );
}
