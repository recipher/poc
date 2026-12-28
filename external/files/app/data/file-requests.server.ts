// File requests as our staff have them: an Operations team member asks, and
// changes one while it's Open, and an Administrator only sees that they're
// there (ADRs 0109 and 0111).
import type { Author, Result } from "@poc/db";
import { offsetOf, pageSize, pagesOf, shownPage } from "@poc/db";
import { type Asker, platform } from "@poc/fga";
import { listCache } from "@poc/fga/server";
import { type Change, readHistory } from "@poc/history";
import type { Kysely } from "kysely";

import type { DB } from "../../db/types.ts";
import { type FileKind, ukDateOf } from "../lib/file-kinds.ts";
import {
  type AnswerState,
  type AskRequest,
  type FileRequestRefusal,
  type FileRequestStatus,
  isOverdue,
  type Wanted,
} from "../lib/file-requests.ts";
import type { CounterpartyRef } from "../lib/transfers.ts";
import { type Answer, answersTo, answerState } from "./answers.server.ts";
import { nameCounterparties } from "./connected.server.ts";
import {
  changeFileRequest,
  fileRequestRecord,
  lockFileRequest,
  openFileRequest,
} from "./file-request-status.server.ts";
import { askingRefusal, type Sender } from "./recipient.server.ts";
import { snapshot } from "./snapshot.server.ts";
import type { Named } from "./transfer-reads.server.ts";

/** A File request as our staff's list shows it. */
export interface FileRequestListing {
  id: string;
  status: FileRequestStatus;
  overdue: boolean;
  /** Going by the answers the User may know of. */
  answer: AnswerState;
  /** `null` once it's erased. */
  title: string | null;
  kinds: FileKind[];
  /** `YYYY-MM-DD`, or `null` for none. */
  dueOn: string | null;
  counterparty: CounterpartyRef & { name: string };
  legalEntity: Named | null;
  /** The Operations team that has it now, or `null` until there is one. */
  operationsTeam: Named | null;
  askedBy: Author;
  askedAt: Date;
}

export interface FileRequestPage {
  fileRequests: FileRequestListing[];
  page: number;
  pages: number;
}

/** A File request as its page shows it. */
export interface FileRequest extends FileRequestListing {
  /** Whether the User is in its team, and so may change it while it's Open. */
  asks: boolean;
  /** Why its title was erased, if it was. */
  eraseReason: string | null;
  /** Whether the User may erase its title: an Administrator, once it's closed. */
  erasable: boolean;
  /** What has been sent in answer that the User may know of, newest first. */
  answers: Answer[];
  /** Its History, newest first. */
  changes: Change[];
}

/** Every File request, with the names its Copies give what it's about. */
export const fileRequestRows = (db: Kysely<DB>) =>
  db
    .selectFrom("fileRequests")
    .leftJoin(
      "legalEntityCopies",
      "legalEntityCopies.id",
      "fileRequests.legalEntityId",
    )
    // Its Legal Entity's team now, whichever it was when it was asked.
    .leftJoin("operationsTeamCopies", (join) =>
      join.on((eb) =>
        eb(
          "operationsTeamCopies.id",
          "=",
          eb.fn.coalesce(
            "legalEntityCopies.operationsTeamId",
            "fileRequests.operationsTeamId",
          ),
        ),
      ),
    )
    .select((eb) => [
      "fileRequests.id",
      "fileRequests.status",
      "fileRequests.title",
      "fileRequests.kinds",
      "fileRequests.dueOn",
      "fileRequests.counterpartyType",
      "fileRequests.counterpartyId",
      "fileRequests.legalEntityId",
      "fileRequests.askedBy",
      "fileRequests.askedAt",
      "fileRequests.eraseReason",
      "legalEntityCopies.legalName",
      "operationsTeamCopies.name as operationsTeamName",
      eb.fn
        .coalesce(
          "legalEntityCopies.operationsTeamId",
          "fileRequests.operationsTeamId",
        )
        .as("teamId"),
    ]);

type FileRequestRow = Awaited<
  ReturnType<ReturnType<typeof fileRequestRows>["executeTakeFirstOrThrow"]>
>;

/** A Copy may not have arrived yet: its id stands in for its name. */
const named = (id: string | null, name: string | null): Named | null =>
  id === null ? null : { id, name: name ?? id };

/** `rows` as a list shows them, in their order. */
async function listingsOf(
  db: Kysely<DB>,
  rows: readonly FileRequestRow[],
  answers: ReadonlyMap<string, readonly Answer[]>,
): Promise<FileRequestListing[]> {
  const counterparties = await nameCounterparties(
    db,
    rows.map((row) => ({ type: row.counterpartyType, id: row.counterpartyId })),
  );
  return rows.map((row) => ({
    id: row.id,
    status: row.status,
    overdue: isOverdue(row),
    answer: answerState(answers.get(row.id)!),
    title: row.title,
    kinds: row.kinds,
    dueOn: row.dueOn,
    counterparty: {
      type: row.counterpartyType,
      id: row.counterpartyId,
      name: counterparties.find(
        ({ type, id }) =>
          type === row.counterpartyType && id === row.counterpartyId,
      )!.name,
    },
    legalEntity: named(row.legalEntityId, row.legalName),
    operationsTeam: named(row.teamId, row.operationsTeamName),
    askedBy: row.askedBy,
    askedAt: row.askedAt,
  }));
}

/**
 * Page `page` of the File requests `asker`'s User may see: those that are
 * Open first, the soonest due before the rest, then newest first.
 */
export async function listFileRequests(
  db: Kysely<DB>,
  asker: Asker,
  page: number,
): Promise<FileRequestPage> {
  const teams = await asker.listViewable("operations_team", listCache(db));
  const seen = db
    .selectFrom(fileRequestRows(db).as("request"))
    .$if(teams !== "all", (q) =>
      q.where("teamId", "in", teams.length ? [...teams] : [""]),
    );
  const { count } = await seen
    .select((eb) => eb.fn.countAll<string>().as("count"))
    .executeTakeFirstOrThrow();
  const pages = pagesOf(Number(count), pageSize);
  const shown = shownPage(page, pages);
  const rows = await seen
    .selectAll()
    .orderBy((eb) => eb("status", "=", "open"), "desc")
    .orderBy(
      (eb) => eb.case().when("status", "=", "open").then(eb.ref("dueOn")).end(),
      (order) => order.asc().nullsLast(),
    )
    .orderBy("askedAt", "desc")
    .orderBy("id", "desc")
    .limit(pageSize)
    .offset(offsetOf(shown, pageSize))
    .execute();
  const answers = await answersTo(
    db,
    rows.map(({ id }) => id),
    teams === "all" ? "administrator" : "operations_team",
  );
  return {
    fileRequests: await listingsOf(db, rows, answers),
    page: shown,
    pages,
  };
}

/** The Operations team that has the File request `id` now, if it exists. */
const teamOf = (db: Kysely<DB>, id: string) =>
  db
    .selectFrom(
      fileRequestRows(db).where("fileRequests.id", "=", id).as("request"),
    )
    .select("teamId")
    .executeTakeFirst();

/**
 * The File request `id`, or `undefined` when there's none or `asker`'s User
 * may not see it.
 */
export async function readFileRequest(
  db: Kysely<DB>,
  asker: Asker,
  id: string,
): Promise<FileRequest | undefined> {
  const asked = await teamOf(db, id);
  if (!asked) return undefined;
  const administrator = await asker.check(platform, "administrator");
  const { can_view: sees, can_exchange_files: asks } = asked.teamId
    ? await asker.can(`operations_team:${asked.teamId}`, [
        "can_view",
        "can_exchange_files",
      ])
    : { can_view: administrator, can_exchange_files: false };
  if (!sees) return undefined;
  return snapshot(db, async (trx) => {
    const row = await fileRequestRows(trx)
      .where("fileRequests.id", "=", id)
      .executeTakeFirst();
    // It has gone to another team since they were asked about.
    if (!row || row.teamId !== asked.teamId) return undefined;
    const answers = await answersTo(
      trx,
      [id],
      administrator ? "administrator" : "operations_team",
    );
    const [listing] = await listingsOf(trx, [row], answers);
    const { changes } = await readHistory(trx, {
      record: fileRequestRecord,
      id,
      size: 100,
    });
    return {
      ...listing!,
      asks,
      eraseReason: row.eraseReason,
      erasable: administrator && row.status !== "open" && row.title !== null,
      answers: answers
        .get(id)!
        // One with no Legal Entity may have been given to another team since.
        .filter(({ teamId }) => administrator || teamId === asked.teamId),
      changes,
    };
  });
}

/** Asks a Counterparty for files, as one of the team's members: its id. */
export async function askForFiles(
  sender: Pick<Sender, "db" | "author" | "asker" | "lister">,
  request: AskRequest,
): Promise<Result<string, FileRequestRefusal>> {
  // Not whether files may go to it: one with no Overseas basis may be asked
  // for some (ADR 0118).
  const failure = await askingRefusal(sender, request);
  if (failure) return { ok: false, failure };
  if (isPast(request.dueOn)) return { ok: false, failure: "duePast" };
  const id = await sender.db
    .transaction()
    .execute((trx) => openFileRequest(trx, sender.author, request));
  return { ok: true, value: id };
}

const isPast = (dueOn: string | null) =>
  dueOn !== null && dueOn < ukDateOf(new Date());

/**
 * Corrects what an Open File request asks for, or closes it, as one of its
 * team's members. An edit that changes nothing makes no Change.
 */
export async function updateFileRequest(
  { db, author, asker }: Pick<Sender, "db" | "author" | "asker">,
  id: string,
  change: Wanted | { closeAs: Exclude<FileRequestStatus, "open"> },
): Promise<Result<undefined, FileRequestRefusal>> {
  const teamId = (await teamOf(db, id))?.teamId;
  if (
    !teamId ||
    !(await asker.check(`operations_team:${teamId}`, "can_exchange_files", {
      mutation: true,
    }))
  ) {
    return { ok: false, failure: "notPermitted" };
  }
  return db.transaction().execute(async (trx) => {
    const locked = (await lockFileRequest(trx, id))!;
    if (locked.status !== "open") {
      return { ok: false, failure: "closed" } as const;
    }
    if ("closeAs" in change) {
      await changeFileRequest(trx, author, locked, {
        status: change.closeAs,
        closedAt: new Date(),
      });
      return { ok: true, value: undefined } as const;
    }
    const { title, kinds, dueOn } = change;
    // One already overdue can still have its title put right.
    if (dueOn !== locked.dueOn && isPast(dueOn)) {
      return { ok: false, failure: "duePast" } as const;
    }
    if (
      title !== locked.title ||
      dueOn !== locked.dueOn ||
      kinds.join() !== locked.kinds.join()
    ) {
      await changeFileRequest(trx, author, locked, { title, kinds, dueOn });
    }
    return { ok: true, value: undefined } as const;
  });
}
