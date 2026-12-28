/**
 * Putting an Arrival right (ADR 0083): its kind, expected and
 * actual dates and number of children, edited as `arrivalEditProblem`
 * lets the Worker or an Approver, and its History read while it's shown.
 * Nothing is announced: another open page shows it on its next load.
 */
import { type Author, type Result } from "@poc/db";
import { writeThenDrain } from "@poc/events/server";
import { readHistory } from "@poc/history";
import type { Kysely } from "kysely";

import type { DB } from "../../db/types.ts";
import type { ArrivalChange } from "../lib/arrival-history.ts";
import {
  arrivalEditProblem,
  type ArrivalFacts,
  type ArrivalRole,
} from "../lib/arrivals.ts";
import {
  type Arrival,
  arrivalRecord,
  readArrivals,
  writeArrivalEdit,
} from "./arrivals.server.ts";
import { lockWorker } from "./time-off-core.server.ts";
import type { TimeOffReads } from "./time-off-reads.server.ts";

/** An edit of the Worker with `workerId`'s Arrival `id`: what it becomes. */
export type ArrivalEdit = { id: string; workerId: string } & ArrivalFacts;

/**
 * What an edit did: made it, or refused it, because the Worker has no
 * such Arrival (`notFound`), they're Archived (`workerArchived`), the
 * Worker may edit it no more (`notAllowed`), its actual date is in the
 * future (`actualInFuture`), or it changes nothing (`unchanged`).
 */
export type EditArrivalResult = Result<
  ArrivalFacts & { id: string; version: number },
  "notFound" | "workerArchived" | "notAllowed" | "actualInFuture" | "unchanged"
>;

/** An Arrival opened, with its History newest first. */
export interface OpenedArrival {
  arrival: Arrival;
  history: ArrivalChange[];
}

/** What `createArrivalEdits` gives. */
export interface ArrivalEdits {
  /**
   * Edits the Arrival as `role`, today being `today`, by the User, with
   * its Edited Change. Refused as `EditArrivalResult` says. Takes the
   * Worker's advisory lock, as writes to their Time off do.
   */
  editArrival(
    input: ArrivalEdit,
    role: ArrivalRole,
    today: string,
  ): Promise<EditArrivalResult>;
  /**
   * The Worker's Arrival `id` with its History, while it's shown, with
   * Standing Time off; none otherwise, or when they have no such Arrival.
   */
  openedArrival(
    workerId: string,
    id: string,
    today: string,
  ): Promise<OpenedArrival | undefined>;
}

/** Arrivals edited as `author`, the Worker read through `reads`. */
export function createArrivalEdits(
  db: Kysely<DB>,
  author: Author,
  reads: TimeOffReads,
): ArrivalEdits {
  return {
    async editArrival({ id, workerId, ...next }, role, today) {
      const found = await reads.workerPolicy(workerId);
      if (!found) return { ok: false, failure: "notFound" };
      if (found.worker.archived) {
        return { ok: false, failure: "workerArchived" };
      }
      return writeThenDrain(
        db,
        undefined,
        async (trx): Promise<EditArrivalResult> => {
          await lockWorker(trx, workerId);
          const current = await trx
            .selectFrom("arrivals")
            .select([
              "id",
              "version",
              "kind",
              "children",
              "expectedDate",
              "actualDate",
            ])
            .where("id", "=", id)
            .where("workerId", "=", workerId)
            .forUpdate()
            .executeTakeFirst();
          if (!current) return { ok: false, failure: "notFound" };
          const problem = arrivalEditProblem(current, next, role, today);
          if (problem) return { ok: false, failure: problem };
          const value = await writeArrivalEdit(
            trx,
            author,
            workerId,
            current,
            next,
          );
          return { ok: true, value };
        },
      );
    },

    async openedArrival(workerId, id, today) {
      const arrival = (await readArrivals(db, workerId, today)).find(
        (arrival) => arrival.id === id,
      );
      if (!arrival?.shown) return undefined;
      const { changes } = await readHistory(db, {
        record: arrivalRecord,
        id,
        size: 100,
      });
      return {
        arrival,
        history: changes.map((change) => ({
          id: change.id,
          kind: change.kind,
          by: change.by,
          at: change.at.toISOString(),
          before: change.before,
          after: change.after,
        })),
      };
    },
  };
}
