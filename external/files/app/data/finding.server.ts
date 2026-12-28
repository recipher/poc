// Finding Transfers and File requests for the Tools: everything the User's own
// pages show them, as our staff, as a Counterparty's people or as both, by the
// same rules, and nothing of what was in one (ADR 0117). None of it ever says
// that a Transfer is a Misdelivery, nor lets a filter or a count tell.
import { offsetOf, pageSize, pagesOf, shownPage } from "@poc/db";
import type { Asker } from "@poc/fga";
import { type Kysely, sql } from "kysely";

import type { DB } from "../../db/types.ts";
import { type DownloadRefusal, receivingSide } from "../lib/downloads.ts";
import { entryPath } from "../lib/everything.ts";
import { type FileKind, fileKinds, ukDateOf } from "../lib/file-kinds.ts";
import { type FileRequestStatus, isOverdue } from "../lib/file-requests.ts";
import { listPageHref } from "../lib/list-page.ts";
import type { TransferStatus } from "../lib/transfers.ts";
import { answerPath, listParams, yourFilesPath } from "../lib/your-files.ts";
import { answersLeft, answersTo } from "./answers.server.ts";
import { counterparties } from "./connected.server.ts";
import { downloadRefusal, isOnSide } from "./download-access.server.ts";
import { collectedAt } from "./downloads.server.ts";
import { entriesOf, seenTeams, type Teams } from "./entries.server.ts";
import { fileRequestRows } from "./file-requests.server.ts";
import { openTo } from "./own-file-requests.server.ts";
import type { OwnCounterparty } from "./own-side.server.ts";
import { ownTransferRows } from "./own-transfers.server.ts";
import { snapshot } from "./snapshot.server.ts";
import { transferRows } from "./transfer-reads.server.ts";
import { ukDayStart } from "./uk-days.server.ts";
import { eachWordIn } from "./words.server.ts";

/** Whether the User's own side was sent a Transfer, or sent it. */
export type FoundDirection = "received" | "sent";

/** What both are found by. Dates are the UK's, `YYYY-MM-DD`, both included. */
interface Asked {
  /** Words that are all in the Counterparty's name. */
  counterparty?: string;
  /** Words that are all in the Legal Entity's legal name. */
  legalEntity?: string;
  kind?: FileKind;
  page?: number;
}

export interface TransfersAsked extends Asked {
  direction?: FoundDirection;
  status?: TransferStatus;
  sentFrom?: string;
  sentTo?: string;
  /** By the last day it can be downloaded. */
  expiresFrom?: string;
  expiresTo?: string;
}

export interface FileRequestsAsked extends Asked {
  /** `open` has the overdue ones too. */
  status?: FileRequestStatus | "overdue";
  dueFrom?: string;
  dueTo?: string;
}

/** A page of what was found. */
export interface Found<Item> {
  items: Item[];
  total: number;
  page: number;
  pages: number;
}

/** A Transfer the User may know of, and nothing of what it held. */
export interface FoundTransfer {
  direction: FoundDirection;
  counterparty: string;
  /** Its Operations team's name now, or `null` until it has one. */
  operationsTeam: string | null;
  /** Its legal name: `null` for none, or once it's hidden from the User. */
  legalEntity: string | null;
  status: TransferStatus;
  files: number;
  /** Each File kind it has, once. */
  kinds: FileKind[];
  sentAt: Date;
  /** The last day it can be downloaded, `YYYY-MM-DD`. */
  expiresOn: string;
  /** When the side it's to first downloaded any of it, if it has. */
  collectedAt: Date | null;
  /** Why the User can't download it now, or `null` when they can. */
  refusal: DownloadRefusal | null;
  /** The page in Files that shows it to them. */
  href: string;
}

/** A File request the User may see, without its title. */
export interface FoundFileRequest {
  counterparty: string;
  legalEntity: string | null;
  kinds: FileKind[];
  status: FileRequestStatus;
  dueOn: string | null;
  overdue: boolean;
  /** How many Transfers have answered it, by `answersLeft`. */
  answers: number;
  href: string;
}

/** The ids of what our staff's pages show `teams`' members, of one `kind`. */
const staffIds = (db: Kysely<DB>, teams: Teams, kind: "transfer" | "request") =>
  entriesOf(db, teams).where("entry.kind", "=", kind).select("entry.id");

/**
 * Every Transfer the User may know of: `byStaff`, whether our staff's pages
 * show it to them, and `place`, where it is, from 1, in their own list of its
 * direction, if they're one of its Counterparty's people.
 */
const transfersSeen = (
  db: Kysely<DB>,
  teams: Teams,
  own: readonly OwnCounterparty[],
) =>
  db
    .selectFrom(transferRows(db).as("transfer"))
    .leftJoin(
      staffIds(db, teams, "transfer").as("staff"),
      "staff.id",
      "transfer.id",
    )
    .leftJoin(
      db
        .selectFrom(ownTransferRows(db, own).as("each"))
        .select([
          "each.id",
          sql<string>`row_number() over (
            partition by direction order by sent_at desc, id desc
          )`.as("place"),
        ])
        .as("own"),
      "own.id",
      "transfer.id",
    )
    .where((eb) =>
      eb.or([eb("staff.id", "is not", null), eb("own.id", "is not", null)]),
    )
    .selectAll("transfer")
    .select((eb) => [
      "own.place",
      eb("staff.id", "is not", null).as("byStaff"),
      sql<FoundDirection>`case
        when (own.id is not null) = (transfer.direction = 'out')
        then 'received' else 'sent' end`.as("way"),
      sql<string>`coalesce(counterparty_name, counterparty_id)`.as("who"),
      // A Counterparty no longer sees the Legal Entity of what we took back,
      // or of a Misdelivery that had already Expired. One that only Expired
      // goes without too, as the difference would tell which it was.
      sql<string | null>`case
        when staff.id is null and transfer.direction = 'out'
          and transfer.status in ('recalled', 'expired', 'erased')
        then null else legal_name end`.as("about"),
    ]);

/**
 * A page of the Transfers `asker`'s User may know of that `asked` leaves,
 * newest first. `own` is what `listOwnCounterparties` answers.
 */
export async function findTransfers(
  db: Kysely<DB>,
  asker: Asker,
  own: readonly OwnCounterparty[],
  asked: TransfersAsked,
): Promise<Found<FoundTransfer>> {
  const teams = await seenTeams(db, asker);
  const found = await snapshot(db, async (trx) => {
    const matching = trx
      .selectFrom(transfersSeen(trx, teams, own).as("found"))
      .where((eb) => {
        const { direction, status, kind } = asked;
        const { sentFrom, sentTo, expiresFrom, expiresTo } = asked;
        return eb.and([
          ...namesMatch(asked),
          ...(direction ? [eb("way", "=", direction)] : []),
          ...(status ? [eb("status", "=", status)] : []),
          ...(kind
            ? [
                eb.exists(
                  eb
                    .selectFrom("transferFiles")
                    .select("transferFiles.id")
                    .whereRef("transferFiles.transferId", "=", "found.id")
                    .where("transferFiles.kind", "=", kind),
                ),
              ]
            : []),
          ...(sentFrom ? [eb("sentAt", ">=", ukDayStart(sentFrom))] : []),
          ...(sentTo ? [eb("sentAt", "<", ukDayStart(sentTo, 1))] : []),
          ...(expiresFrom ? [eb("expiresOn", ">=", expiresFrom)] : []),
          ...(expiresTo ? [eb("expiresOn", "<=", expiresTo)] : []),
        ]);
      });
    const { count } = await matching
      .select((eb) => eb.fn.countAll<string>().as("count"))
      .executeTakeFirstOrThrow();
    const paged = pagedBy(count, asked.page);
    const rows = await matching
      .selectAll()
      .orderBy("sentAt", "desc")
      .orderBy("id", "desc")
      .limit(pageSize)
      .offset(offsetOf(paged.page, pageSize))
      .execute();
    const kinds = await kindsOf(
      trx,
      rows.map(({ id }) => id),
    );
    const items = [];
    for (const row of rows) {
      const collected = [...(await collectedAt(trx, row)).values()];
      items.push({
        row,
        kinds: kinds.get(row.id) ?? [],
        collectedAt: collected.length
          ? new Date(Math.min(...collected.map(Number)))
          : null,
      });
    }
    return { ...paged, items };
  });

  // Asked once a team, after the snapshot, which holds a connection.
  const member = new Map<string | null, Promise<boolean>>();
  const isMember = (row: (typeof found.items)[number]["row"]) => {
    const { teamId, counterpartyType: type, counterpartyId: id } = row;
    if (!member.has(teamId)) {
      const ends = { teamId, counterparty: { type, id } };
      member.set(teamId, isOnSide(asker, ends, "operations_team"));
    }
    return member.get(teamId)!;
  };
  return {
    ...found,
    items: await Promise.all(
      found.items.map(async ({ row, kinds, collectedAt }) => ({
        direction: row.way,
        counterparty: row.who,
        operationsTeam: row.operationsTeamName,
        legalEntity: row.about,
        status: row.status,
        files: kinds.length,
        kinds: fileKinds.filter((kind) => kinds.includes(kind)),
        sentAt: row.sentAt,
        expiresOn: row.expiresOn,
        collectedAt,
        refusal: refusalOf(row, {
          member: Boolean(row.byStaff) && (await isMember(row)),
          own: row.place !== null,
        }),
        href: row.byStaff
          ? entryPath({ kind: "transfer", id: row.id })
          : ownListHref(listParams[row.direction], Number(row.place)),
      })),
    ),
  };
}

/**
 * Why someone on either or neither side of `row` can't download it now, or
 * `null` when they can. Someone on neither, as an Administrator may be, is
 * told what its receiving side would be, where that is why.
 */
function refusalOf(
  row: Parameters<typeof downloadRefusal>[0],
  { member, own }: { member: boolean; own: boolean },
): DownloadRefusal | null {
  const refusals = [
    downloadRefusal(row, "operations_team", member),
    downloadRefusal(row, "counterparty", own),
  ];
  if (refusals.includes(undefined)) return null;
  return (
    [
      ...refusals,
      downloadRefusal(row, receivingSide(row.direction), true),
    ].find((refusal) => refusal && refusal !== "notPermitted") ?? "notPermitted"
  );
}

/** The page of a Counterparty's own list `param` that holds its `place`th. */
function ownListHref(param: string, place: number): string {
  const page = Math.ceil(place / pageSize);
  return page > 1
    ? listPageHref(yourFilesPath, new URLSearchParams(), param, page)
    : yourFilesPath;
}

/** The File kind of each of the files of each of the Transfers `ids`. */
async function kindsOf(
  db: Kysely<DB>,
  ids: readonly string[],
): Promise<Map<string, FileKind[]>> {
  const kinds = new Map<string, FileKind[]>(ids.map((id) => [id, []]));
  if (ids.length === 0) return kinds;
  const files = await db
    .selectFrom("transferFiles")
    .select(["transferId", "kind"])
    .where("transferId", "in", ids)
    .execute();
  for (const { transferId, kind } of files) kinds.get(transferId)!.push(kind);
  return kinds;
}

/** Whether what was found is with, and about, who `asked` names. */
const namesMatch = ({ counterparty = "", legalEntity = "" }: Asked) => [
  ...eachWordIn(sql<string>`who`, counterparty),
  // Nothing hidden from the User matches, as there `about` is null.
  ...eachWordIn(sql<string>`about`, legalEntity),
];

/** The page to show of `count` found, `asked` for: the last for one past it. */
function pagedBy(count: string, asked = 1) {
  const total = Number(count);
  const pages = pagesOf(total, pageSize);
  return { total, page: shownPage(asked, pages), pages };
}

/**
 * Every File request the User may see: `byStaff`, whether our staff's pages
 * show it to them, and otherwise an Open one asked of one of `own`.
 */
const fileRequestsSeen = (
  db: Kysely<DB>,
  teams: Teams,
  own: readonly OwnCounterparty[],
) =>
  db
    .selectFrom(fileRequestRows(db).as("request"))
    .leftJoin(
      staffIds(db, teams, "request").as("staff"),
      "staff.id",
      "request.id",
    )
    .leftJoin(
      db.selectFrom(openTo(db, own).as("each")).select("each.id").as("own"),
      "own.id",
      "request.id",
    )
    .leftJoin(counterparties(db).as("party"), (join) =>
      join
        .onRef("party.type", "=", "request.counterpartyType")
        .onRef("party.id", "=", "request.counterpartyId"),
    )
    .where((eb) =>
      eb.or([eb("staff.id", "is not", null), eb("own.id", "is not", null)]),
    )
    .selectAll("request")
    .select((eb) => [
      eb("staff.id", "is not", null).as("byStaff"),
      eb("own.id", "is not", null).as("isOwn"),
      // A Copy may not have arrived yet: its id stands in for its name.
      eb.fn.coalesce("party.name", "request.counterpartyId").as("who"),
      "request.legalName as about",
    ]);

/**
 * A page of the File requests `asker`'s User may see that `asked` leaves: the
 * Open ones first, then the soonest due. `own` is what `listOwnCounterparties`
 * answers.
 */
export async function findFileRequests(
  db: Kysely<DB>,
  asker: Asker,
  own: readonly OwnCounterparty[],
  asked: FileRequestsAsked,
): Promise<Found<FoundFileRequest>> {
  const teams = await seenTeams(db, asker);
  return snapshot(db, async (trx) => {
    const matching = trx
      .selectFrom(fileRequestsSeen(trx, teams, own).as("found"))
      .where((eb) => {
        const { status, kind, dueFrom, dueTo } = asked;
        return eb.and([
          ...namesMatch(asked),
          ...(status === "overdue"
            ? // `isOverdue`, for a query.
              [
                eb("status", "=", "open"),
                eb("dueOn", "<", ukDateOf(new Date())),
              ]
            : status
              ? [eb("status", "=", status)]
              : []),
          ...(kind ? [sql<boolean>`${kind} = any(kinds)`] : []),
          ...(dueFrom ? [eb("dueOn", ">=", dueFrom)] : []),
          ...(dueTo ? [eb("dueOn", "<=", dueTo)] : []),
        ]);
      });
    const { count } = await matching
      .select((eb) => eb.fn.countAll<string>().as("count"))
      .executeTakeFirstOrThrow();
    const paged = pagedBy(count, asked.page);
    const rows = await matching
      .selectAll()
      .orderBy(sql`status = 'open'`, "desc")
      .orderBy("dueOn", (order) => order.asc().nullsLast())
      .orderBy("askedAt", "desc")
      .orderBy("id", "desc")
      .limit(pageSize)
      .offset(offsetOf(paged.page, pageSize))
      .execute();
    const idsOf = (isOwn: boolean) =>
      rows.filter((row) => Boolean(row.isOwn) === isOwn).map(({ id }) => id);
    // Whoever sent the answers knows of every one, and so does an
    // Administrator.
    const answers = new Map([
      ...(await answersTo(trx, idsOf(true), "counterparty")),
      ...(await answersTo(
        trx,
        idsOf(false),
        teams === "all" ? "administrator" : "operations_team",
      )),
    ]);
    return {
      ...paged,
      items: rows.map((row) => ({
        counterparty: row.who,
        legalEntity: row.about,
        kinds: row.kinds,
        status: row.status,
        dueOn: row.dueOn,
        overdue: isOverdue(row),
        answers: answersLeft(answers.get(row.id)!),
        href: row.byStaff
          ? entryPath({ kind: "request", id: row.id })
          : answerPath(row.id),
      })),
    };
  });
}
