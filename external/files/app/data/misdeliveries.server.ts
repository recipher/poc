// The Administrators' evidence of each Misdelivery (ADR 0115): a list of
// them all, and what's known of one, for a report of the breach. Each
// function asks FGA itself whether the User is an Administrator.
import { offsetOf, pageSize, pagesOf, type Result, shownPage } from "@poc/db";
import type { Asker, UserLister } from "@poc/fga";
import type { Kysely } from "kysely";

import type { DB } from "../../db/types.ts";
import { receivingSide } from "../lib/downloads.ts";
import { type FileKind, fileKindLabel } from "../lib/file-kinds.ts";
import { personText } from "../lib/misdeliveries.ts";
import type { MistakeReason } from "../lib/mistakes.ts";
import { recallReasons } from "../lib/recalling.ts";
import type {
  CounterpartyRef,
  TransferDirection,
  TransferStatus,
} from "../lib/transfers.ts";
import {
  copyHolders,
  isDone,
  reachable,
  type ReachableHolder,
} from "./deleting-copies.server.ts";
import type { TransferOpener } from "./openers.server.ts";
import { isAdministrator } from "./administrator.server.ts";
import { type Named, named } from "./named.server.ts";
import { snapshot } from "./snapshot.server.ts";
import {
  misdeliveryOf,
  readTransfer,
  type Transfer,
  type TransferChange,
  transferRows,
} from "./transfer-reads.server.ts";
import { reported } from "./visibility.server.ts";

/** A Misdelivery, as the list shows it. */
export interface MisdeliveryRow {
  /** The Transfer's id. */
  id: string;
  /** When it was recalled for a mistake, or marked as one. */
  at: Date;
  direction: TransferDirection;
  counterparty: CounterpartyRef & { name: string };
  operationsTeam: Named | null;
  kinds: FileKind[];
  reason: MistakeReason;
  /** How many people downloaded it. */
  people: number;
  /** How many of them have confirmed or been settled. */
  done: number;
  /** How many of the rest have left, or say that they can't confirm. */
  toContact: number;
}

export interface MisdeliveryPage {
  /** The latest first. */
  misdeliveries: MisdeliveryRow[];
  page: number;
  pages: number;
  total: number;
  /** How many Transfers are Reported, and may become one. */
  reported: number;
}

/** One thing that happened to a Misdelivery, in words. */
export interface Moment {
  at: Date;
  text: string;
  /** What someone wrote about it: `null` once it's Erased. */
  note: string | null;
}

/** Who could have opened it at one moment, by side. */
export interface OpenersThen {
  at: Date;
  /** Which moment, in words. */
  when: string;
  receiving: Omit<TransferOpener, "side">[];
  sending: Omit<TransferOpener, "side">[];
}

/** Everything Files knows of a Misdelivery. */
export interface Misdelivery {
  /** The Transfer's id. */
  id: string;
  direction: TransferDirection;
  counterparty: CounterpartyRef & { name: string };
  operationsTeam: Named | null;
  legalEntity: Named | null;
  /** `null` once it's Erased, as each file's name is. */
  title: string | null;
  files: { id: string; name: string | null; kind: FileKind; size: number }[];
  reason: MistakeReason;
  copies: ReachableHolder[];
  /** Oldest first. */
  moments: Moment[];
  /** When it became Available, and each time it was Reported and taken back. */
  openers: OpenersThen[];
}

/** What reads them, and who's asking. */
interface Reader {
  db: Kysely<DB>;
  asker: Asker;
  lister: UserLister;
}

const notPermitted = { ok: false, failure: "notPermitted" } as const;

/** Page `page` of every Misdelivery, whichever side sent it. */
export async function listMisdeliveries(
  { db, asker, lister }: Reader,
  page: number,
): Promise<Result<MisdeliveryPage, "notPermitted">> {
  if (!(await isAdministrator(asker))) return notPermitted;
  const { rows, held, kinds, ...listed } = await snapshot(db, async (trx) => {
    const { misdeliveries, waiting } = await trx
      .selectFrom("transfers")
      .select((eb) => [
        eb.fn
          .countAll<string>()
          .filterWhere("misdeliveryAt", "is not", null)
          .as("misdeliveries"),
        eb.fn.countAll<string>().filterWhere(reported(eb)).as("waiting"),
      ])
      // Which `transfers_mistakes_idx` holds.
      .where((eb) =>
        eb.or([
          eb("reportedAt", "is not", null),
          eb("misdeliveryAt", "is not", null),
        ]),
      )
      .executeTakeFirstOrThrow();
    const pages = pagesOf(Number(misdeliveries), pageSize);
    const shown = shownPage(page, pages);
    const rows = await transferRows(trx)
      .where("transfers.misdeliveryAt", "is not", null)
      .orderBy("transfers.misdeliveryAt", "desc")
      .orderBy("transfers.id", "desc")
      .limit(pageSize)
      .offset(offsetOf(shown, pageSize))
      .execute();
    const ids = rows.map(({ id }) => id);
    return {
      rows,
      held: await copyHolders(trx, ids),
      kinds:
        ids.length === 0
          ? []
          : await trx
              .selectFrom("transferFiles")
              .select(["transferId", "kind"])
              .where("transferId", "in", ids)
              .orderBy("position")
              .execute(),
      page: shown,
      pages,
      total: Number(misdeliveries),
      reported: Number(waiting),
    };
  });
  // Asked once nothing is held in the database, as FGA may take a while.
  const copies = await reachable(
    db,
    lister,
    rows.map((row) => ({
      sides: {
        direction: row.direction,
        teamId: row.teamId,
        counterparty: { type: row.counterpartyType, id: row.counterpartyId },
      },
      holders: held.get(row.id)!,
    })),
  );
  return {
    ok: true,
    value: {
      ...listed,
      misdeliveries: rows.map((row, i) => {
        const { at, reason } = misdeliveryOf(row)!;
        const left = copies[i]!.filter((holder) => !isDone(holder));
        return {
          id: row.id,
          at,
          direction: row.direction,
          counterparty: {
            type: row.counterpartyType,
            id: row.counterpartyId,
            name: row.counterpartyName ?? row.counterpartyId,
          },
          operationsTeam: named(row.teamId, row.operationsTeamName),
          kinds: kinds.flatMap(({ transferId, kind }) =>
            transferId === row.id ? [kind] : [],
          ),
          reason,
          people: copies[i]!.length,
          done: copies[i]!.length - left.length,
          toContact: left.filter(({ contact, answer }) => contact ?? answer)
            .length,
        };
      }),
    },
  };
}

/** What's known of the Misdelivery `id`, or `undefined` if it isn't one. */
export async function readMisdelivery(
  { db, asker, lister }: Reader,
  userId: string,
  id: string,
): Promise<Result<Misdelivery | undefined, "notPermitted">> {
  if (!(await isAdministrator(asker))) return notPermitted;
  const transfer = await readTransfer({ db, asker, lister }, userId, id);
  if (!transfer?.misdelivery) return { ok: true, value: undefined };
  return {
    ok: true,
    value: {
      id,
      direction: transfer.direction,
      counterparty: transfer.counterparty,
      operationsTeam: transfer.operationsTeam,
      legalEntity: transfer.legalEntity,
      title: transfer.title,
      // An Administrator is always told each one's size.
      files: transfer.files.map(({ id, name, kind, size }) => ({
        id,
        name,
        kind,
        size: size!,
      })),
      reason: transfer.misdelivery.reason,
      copies: transfer.copies!,
      moments: await momentsOf(db, transfer),
      openers: await openersOf(db, transfer),
    },
  };
}

/** Everything that happened to `transfer`, oldest first, as things stand. */
async function momentsOf(
  db: Kysely<DB>,
  transfer: Transfer,
): Promise<Moment[]> {
  const { availableAt } = await db
    .selectFrom("transfers")
    .select("availableAt")
    .where("id", "=", transfer.id)
    .executeTakeFirstOrThrow();
  const { id, reports, downloads, files, counterparty, operationsTeam } =
    transfer;
  const said = await db
    .selectFrom("transferCopyAnswers")
    .select(["at", "userName", "userEmail", "confirmed", "note"])
    .where("transferId", "=", id)
    .execute();
  const settled = await db
    .selectFrom("transferCopySettlements")
    .select(["at", "userName", "userEmail", "settledBy", "note"])
    .where("transferId", "=", id)
    .execute();
  const byId = new Map(files.map((file) => [file.id, file]));
  const holder = (row: { userName: string; userEmail: string }) =>
    personText({ name: row.userName, email: row.userEmail });
  return [
    ...transfer.changes.flatMap(
      (change) => momentOf(change, { ...transfer, availableAt }) ?? [],
    ),
    ...reports.flatMap(({ by, at, note, answer }) => [
      { at, text: `Reported as not for them by ${personText(by)}`, note },
      // That it was a mistake is the Change that says so.
      ...(answer?.said === "right"
        ? [
            {
              at: answer.at,
              text: `Said to be right by ${personText(answer.by)}`,
              note: answer.note,
            },
          ]
        : []),
    ]),
    ...downloads.map(({ at, by, side, fileId }) => {
      const { name, kind } = byId.get(fileId)!;
      const as =
        side === "counterparty"
          ? counterparty.name
          : (operationsTeam?.name ?? "the Operations team");
      const file =
        name ?? `a file whose name is erased (${fileKindLabel(kind)})`;
      return {
        at,
        text: `${personText(by)} downloaded ${file}, for ${as}`,
        note: null,
      };
    }),
    ...said.map((row) => ({
      at: row.at,
      text: row.confirmed
        ? `${holder(row)} says they deleted their copies and passed none on`
        : `${holder(row)} says they can’t confirm they deleted their copies`,
      note: row.note,
    })),
    ...settled.map((row) => ({
      at: row.at,
      text: `${holder(row)}’s copies marked settled outside Files by ${personText(row.settledBy)}`,
      note: row.note,
    })),
  ].sort((a, b) => a.at.getTime() - b.at.getTime());
}

/**
 * One Change in words, unless what it says is said in full elsewhere. It's
 * dated as the Transfer dates it, where it does, by the clock that dates
 * Downloads and what people said, so that they're in order.
 */
function momentOf(
  { kind, by, after, givenTo, ...change }: TransferChange,
  {
    sentAt,
    availableAt,
    recall,
    misdelivery,
    eraseReason,
  }: Transfer & { availableAt: Date | null },
): Moment | undefined {
  const who = personText(by);
  const at = after.misdelivery ? misdelivery!.at : change.at;
  if (kind === "added") {
    return { at: sentAt, text: `Sent by ${who}`, note: null };
  }
  if (givenTo) {
    return { at, text: `Given to ${givenTo} by ${who}`, note: null };
  }
  switch (after.status as TransferStatus | undefined) {
    case "available":
      return { at: availableAt ?? at, text: "Became Available", note: null };
    case "recalled":
      return {
        at,
        text: `Recalled by ${who}: ${recallReasons[recall!.reason]}`,
        note: recall!.note,
      };
    case "expired":
      return { at, text: "Expired", note: null };
    case "erased":
      return { at, text: `Erased by ${who}`, note: eraseReason };
  }
  // Without a status, a Change is a report, which has its own, or this.
  return after.misdelivery
    ? {
        at,
        text: `Marked as a Misdelivery by ${who}: ${recallReasons[misdelivery!.reason]}`,
        note: misdelivery!.note,
      }
    : undefined;
}

/** Who could open `transfer` at each moment Files kept them, oldest first. */
async function openersOf(
  db: Kysely<DB>,
  { id, direction, changes }: Transfer,
): Promise<OpenersThen[]> {
  const kept = await db
    .selectFrom("transferOpeners")
    .select(["version", "side", "name", "email"])
    .where("transferId", "=", id)
    .orderBy("email")
    .execute();
  return [...changes].reverse().flatMap(({ version, at, after }) => {
    const when = keptWhen(after);
    if (!when) return [];
    const on = (receives: boolean) =>
      kept
        .filter(
          (each) =>
            each.version === version &&
            (each.side === receivingSide(direction)) === receives,
        )
        .map(({ name, email }) => ({ name, email }));
    return [{ at, when, receiving: on(true), sending: on(false) }];
  });
}

/** Which of the moments who could open it is kept at a Change is, if any. */
function keptWhen(after: TransferChange["after"]): string | undefined {
  if (after.status === "available") return "When it became Available";
  if (after.status === "recalled") return "When it was Recalled";
  if (after.misdelivery) return "When it was marked as a Misdelivery";
  return after.reported ? "When it was Reported" : undefined;
}
