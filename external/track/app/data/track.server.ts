// Track's data (the seam every loader, action and Tool reads and writes
// through): `createTrackData`, for one request's User, set on
// `trackDataContext` by the root's middleware. What a User may see is
// decided here, asked of FGA through the request's asker.
import { type Author, newId } from "@poc/db";
import { type Asker, platform } from "@poc/fga";
import { type RecordChangesPage, readHistory } from "@poc/history";
import type { Kysely, Selectable } from "kysely";
import { createContext } from "react-router";

import type { DB, PayRunNotes } from "../../db/types.ts";
import type { CycleKind, MilestoneState } from "../lib/pay-runs.ts";
import {
  payRunMilestoneRecord,
  payRunRecord,
} from "./pay-run-history.server.ts";

/** A record a Pay run names, by Entities' or Account's id and its name. */
export interface Named {
  id: string;
  /** Its id, while Track's Copy doesn't hold it. */
  name: string;
}

/** A Pay run as the Pay runs list shows it. */
export interface PayRunListing {
  /** Track's own id, the same across Schedule versions. */
  id: string;
  cycleKind: CycleKind;
  payDate: string;
  payGroup: Named;
  /** Its Pay group's, or `null` while Track's Copies don't say which. */
  legalEntity: Named | null;
}

/** One Milestone of a Pay run, in order. */
export interface PayRunMilestone {
  id: string;
  position: number;
  name: string;
  side: string;
  role: string | null;
  plannedDate: string;
  state: MilestoneState;
}

/** A Pay run as its page shows it. */
export interface PayRun extends PayRunListing {
  /** The Schedule version it holds now: Entities' id and its `number`. */
  scheduleId: string;
  scheduleNumber: number;
  /** Its Pay period, `null` for an Off-cycle. */
  periodFirstDay: string | null;
  periodLastDay: string | null;
  /** Its Legal Entity's, or `null` when Internal or not yet known. */
  account: Named | null;
  /** Its live Milestones, in order. */
  milestones: PayRunMilestone[];
}

/** A Note an Administrator keeps on a Pay run: never changed or removed. */
export interface PayRunNote {
  id: string;
  /** Plain text, trimmed, its line breaks kept. */
  text: string;
  /** Who wrote it, as they were then. */
  by: Author;
  /** When it was written. */
  at: Date;
}

/** What adding a Note did: added it, or why not. */
export type AddedNote =
  | { ok: true; note: PayRunNote }
  | { ok: false; failure: "notPermitted" | "notFound" };

export interface TrackData {
  /**
   * The Pay runs the User may see, by Pay date then id: every one for an
   * Administrator, none for anyone else.
   */
  listPayRuns(): Promise<PayRunListing[]>;
  /**
   * The Pay run `id`, with its live Milestones in order, or `undefined`
   * when Track holds none or the User may not see it.
   */
  readPayRun(id: string): Promise<PayRun | undefined>;
  /**
   * Page `page` of the History of the Pay run `id` and every one of its
   * Milestones, as one, newest first, or `undefined` when the User isn't
   * an Administrator, who alone sees History.
   */
  readPayRunHistory(
    id: string,
    options?: { page?: number },
  ): Promise<RecordChangesPage | undefined>;
  /**
   * The Notes on the Pay run `id`, newest first, or `undefined` when Track
   * holds none or the User isn't an Administrator, who alone sees Notes.
   */
  listPayRunNotes(id: string): Promise<PayRunNote[] | undefined>;
  /**
   * Adds a Note of `text`, already checked and trimmed, to the Pay run
   * `id`, as the User, if FGA, asked live, says they're an Administrator.
   * It's no Change: the Pay run's History and version stay as they are.
   */
  addPayRunNote(id: string, input: { text: string }): Promise<AddedNote>;
}

/** The request's Track data, set by the root's middleware. */
export const trackDataContext = createContext<TrackData>();

/**
 * Track's data, read as `user` and asked of FGA through `asker`, the
 * request's User's (ADR 0036). Each read asks whether the User is an
 * Administrator, `administrator` on `platform:poc`, and throws
 * `FgaUnavailable` when FGA doesn't answer, never a "no".
 */
export function createTrackData(
  db: Kysely<DB>,
  { user, asker }: { user: Author; asker: Asker },
): TrackData {
  const isAdministrator = (options?: { mutation?: boolean }) =>
    asker.check(platform, "administrator", options);
  // The User as a Note keeps them, whatever else the context carries.
  const author: Author = { id: user.id, name: user.name, email: user.email };

  /** Pay runs with the names their Copies give them. */
  const payRuns = () =>
    db
      .selectFrom("payRuns")
      .leftJoin("payGroupCopies", "payGroupCopies.id", "payRuns.payGroupId")
      .leftJoin(
        "legalEntityCopies",
        "legalEntityCopies.id",
        "payGroupCopies.legalEntityId",
      )
      .leftJoin(
        "accountCopies",
        "accountCopies.id",
        "legalEntityCopies.accountId",
      )
      .select([
        "payRuns.id",
        "payRuns.cycleKind",
        "payRuns.payDate",
        "payRuns.payGroupId",
        "payGroupCopies.name as payGroupName",
        "legalEntityCopies.id as legalEntityId",
        "legalEntityCopies.legalName as legalEntityName",
        "legalEntityCopies.accountId",
        "accountCopies.name as accountName",
        "payRuns.scheduleId",
        "payRuns.scheduleNumber",
        "payRuns.periodFirstDay",
        "payRuns.periodLastDay",
      ]);

  type Row = Awaited<
    ReturnType<ReturnType<typeof payRuns>["executeTakeFirstOrThrow"]>
  >;

  const listingOf = (row: Row): PayRunListing => ({
    id: row.id,
    cycleKind: row.cycleKind,
    payDate: row.payDate,
    payGroup: { id: row.payGroupId, name: row.payGroupName ?? row.payGroupId },
    legalEntity:
      row.legalEntityId === null
        ? null
        : {
            id: row.legalEntityId,
            name: row.legalEntityName ?? row.legalEntityId,
          },
  });

  return {
    async listPayRuns() {
      if (!(await isAdministrator())) return [];
      const rows = await payRuns()
        .orderBy("payRuns.payDate")
        .orderBy("payRuns.id")
        .execute();
      return rows.map(listingOf);
    },

    async readPayRun(id) {
      if (!(await isAdministrator())) return undefined;
      const row = await payRuns()
        .where("payRuns.id", "=", id)
        .executeTakeFirst();
      if (!row) return undefined;
      const milestones = await db
        .selectFrom("payRunMilestones")
        .select([
          "id",
          "position",
          "name",
          "side",
          "role",
          "plannedDate",
          "state",
        ])
        .where("payRunId", "=", id)
        .where("removed", "=", false)
        .orderBy("position")
        .execute();
      return {
        ...listingOf(row),
        scheduleId: row.scheduleId,
        scheduleNumber: row.scheduleNumber,
        periodFirstDay: row.periodFirstDay,
        periodLastDay: row.periodLastDay,
        account:
          row.accountId === null
            ? null
            : { id: row.accountId, name: row.accountName ?? row.accountId },
        milestones,
      };
    },

    async readPayRunHistory(id, { page } = {}) {
      if (!(await isAdministrator())) return undefined;
      const milestones = await db
        .selectFrom("payRunMilestones")
        .select("id")
        .where("payRunId", "=", id)
        .execute();
      return readHistory(db, {
        records: [
          { record: payRunRecord, id },
          ...milestones.map((milestone) => ({
            record: payRunMilestoneRecord,
            id: milestone.id,
          })),
        ],
        page,
      });
    },

    async listPayRunNotes(id) {
      if (!(await isAdministrator())) return undefined;
      const payRun = await db
        .selectFrom("payRuns")
        .select("id")
        .where("id", "=", id)
        .executeTakeFirst();
      if (!payRun) return undefined;
      const notes = await db
        .selectFrom("payRunNotes")
        .select(noteColumns)
        .where("payRunId", "=", id)
        .orderBy("at", "desc")
        .orderBy("id", "desc")
        .execute();
      return notes.map(toNote);
    },

    async addPayRunNote(id, { text }) {
      // Live, so a former Administrator can't add one while FGA's reads lag.
      if (!(await isAdministrator({ mutation: true }))) {
        return { ok: false, failure: "notPermitted" };
      }
      const payRun = await db
        .selectFrom("payRuns")
        .select("id")
        .where("id", "=", id)
        .executeTakeFirst();
      if (!payRun) return { ok: false, failure: "notFound" };
      const note = await db
        .insertInto("payRunNotes")
        .values({ id: newId(), payRunId: id, text, author })
        .returning(noteColumns)
        .executeTakeFirstOrThrow();
      return { ok: true, note: toNote(note) };
    },
  };
}

const noteColumns = ["id", "text", "author", "at"] as const;

/** A Note as the pages show it, from its row. */
function toNote({
  author,
  ...note
}: Pick<Selectable<PayRunNotes>, (typeof noteColumns)[number]>): PayRunNote {
  return { ...note, by: author };
}
