// Track's Events (ADR 0068), each added to its outbox in the write's own
// transaction, so it commits with the write or not at all, and published
// once it has: a Pay run made from a Live Schedule or superseded by a later
// version, a Milestone's state or reason moved, and a Note added. Each names
// the Pay run, for the platform's forwarder to nudge its pages. Nothing
// else announces: a Copy update (an Off-cycle Archived or Restored
// included), a late older Schedule version, an equal one.
import { type Author, newId, SYSTEM } from "@poc/db";
import { type TrackEvent, trackDetailTypes, trackSource } from "@poc/events";
import { addToOutbox } from "@poc/events/server";
import type { Kysely } from "kysely";

import type { DB } from "../../db/types.ts";

/** Adds `Pay run added` for the Pay run `payRunId`, made by System. */
export function announcePayRunAdded(trx: Kysely<DB>, payRunId: string) {
  return announce(trx, {
    source: trackSource,
    detailType: trackDetailTypes.payRunAdded,
    detail: { id: newId(), by: SYSTEM, payRunId },
  });
}

/** Adds `Pay run changed` for the Pay run `payRunId`, superseded by System. */
export function announcePayRunChanged(trx: Kysely<DB>, payRunId: string) {
  return announce(trx, {
    source: trackSource,
    detailType: trackDetailTypes.payRunChanged,
    detail: { id: newId(), by: SYSTEM, payRunId },
  });
}

/** Adds `Milestone changed` for a Milestone of `payRunId` `by` moved. */
export function announceMilestoneChanged(
  trx: Kysely<DB>,
  { by, payRunId }: { by: Author; payRunId: string },
) {
  return announce(trx, {
    source: trackSource,
    detailType: trackDetailTypes.milestoneChanged,
    detail: { id: newId(), by, payRunId },
  });
}

/** Adds `Note added` for the Note `id` `by` added to `payRunId`. */
export function announceNoteAdded(
  trx: Kysely<DB>,
  note: { id: string; by: Author; payRunId: string },
) {
  return announce(trx, {
    source: trackSource,
    detailType: trackDetailTypes.noteAdded,
    detail: note,
  });
}

const announce = (trx: Kysely<DB>, event: TrackEvent) =>
  addToOutbox(trx, event);
