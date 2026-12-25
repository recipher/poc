// Track's Events (ADR 0068), each added to its outbox in the write's own
// transaction, so it commits with the write or not at all, and published
// once it has: a Pay run made from a Live Schedule or superseded by a later
// version, or whose Supplementary cycle or Off-cycle was Archived or
// Restored, a Milestone's state or
// reason moved, and a Note added. Each names the Pay run, for the platform's
// forwarder to nudge its pages, and all but a Note's carry it whole, for
// other Apps' Copies, as it stands when it's added: call them last, once
// the write has made its changes and bumped the Pay run's `version`.
// Nothing else announces: any other Copy update, a late older Schedule
// version, an equal one.
import { type Author, newId, SYSTEM } from "@poc/db";
import { type TrackEvent, trackDetailTypes, trackSource } from "@poc/events";
import { addToOutbox } from "@poc/events/server";
import type { Kysely, Transaction } from "kysely";

import type { DB } from "../../db/types.ts";
import { payRunSnapshot } from "./pay-run-snapshot.server.ts";

/** Adds `Pay run added` for the Pay run `payRunId`, made by System. */
export async function announcePayRunAdded(
  trx: Transaction<DB>,
  payRunId: string,
) {
  return announce(trx, {
    source: trackSource,
    detailType: trackDetailTypes.payRunAdded,
    detail: {
      id: newId(),
      by: SYSTEM,
      payRunId,
      payRun: await payRunSnapshot(trx, payRunId),
    },
  });
}

/**
 * Adds `Pay run changed` for the Pay run `payRunId`, superseded, or its
 * Supplementary cycle or Off-cycle Archived or Restored, by System.
 */
export async function announcePayRunChanged(
  trx: Transaction<DB>,
  payRunId: string,
) {
  return announce(trx, {
    source: trackSource,
    detailType: trackDetailTypes.payRunChanged,
    detail: {
      id: newId(),
      by: SYSTEM,
      payRunId,
      payRun: await payRunSnapshot(trx, payRunId),
    },
  });
}

/** Adds `Milestone changed` for a Milestone of `payRunId` `by` moved. */
export async function announceMilestoneChanged(
  trx: Transaction<DB>,
  { by, payRunId }: { by: Author; payRunId: string },
) {
  return announce(trx, {
    source: trackSource,
    detailType: trackDetailTypes.milestoneChanged,
    detail: {
      id: newId(),
      by,
      payRunId,
      payRun: await payRunSnapshot(trx, payRunId),
    },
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
