import type { Author } from "@poc/db";
import type { TimeEvent } from "@poc/events";
import type { Publisher } from "@poc/events/server";
import type { Kysely } from "kysely";
import { createContext } from "react-router";

import type { DB } from "../../db/types.ts";
import {
  type ArrivalEdits,
  createArrivalEdits,
} from "./arrival-edits.server.ts";
import {
  type ApproverTimeOffWrites,
  createApproverTimeOffWrites,
} from "./approver-time-off.server.ts";
import {
  createOccasionEdits,
  type OccasionEdits,
} from "./occasion-edits.server.ts";
import {
  type OpenAbsenceWrites,
  createOpenAbsenceWrites,
} from "./open-absence.server.ts";
import {
  type OwnTimeOffWrites,
  createOwnTimeOffWrites,
} from "./own-time-off.server.ts";
import {
  type TimeOffReads,
  createTimeOffReads,
} from "./time-off-reads.server.ts";

/** What Time's pages read and write of Time off. */
export type TimeOffData = TimeOffReads &
  OwnTimeOffWrites &
  ApproverTimeOffWrites &
  OpenAbsenceWrites &
  ArrivalEdits &
  OccasionEdits;

/** Each route's `TimeOffData`, which the root middleware sets for the request. */
export const timeOffDataContext = createContext<TimeOffData>();

/**
 * Time's Time off, read and written as `author`, whom writes record as
 * their Author. Each write adds its Change and its Event in its own
 * transaction, and drains the outbox to `publisher` once it commits
 * (ADR 0044).
 */
export function createTimeOffData(
  db: Kysely<DB>,
  author: Author,
  publisher: Publisher<TimeEvent>,
): TimeOffData {
  const reads = createTimeOffReads(db, author, publisher);
  return {
    ...reads,
    ...createOwnTimeOffWrites(db, author, publisher, reads),
    ...createApproverTimeOffWrites(db, author, publisher, reads),
    ...createOpenAbsenceWrites(db, author, publisher, reads),
    ...createArrivalEdits(db, author, reads),
    ...createOccasionEdits(db, author, publisher),
  };
}
