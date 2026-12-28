// Reading Transfers as our staff. An Operations team member sees their
// teams', and an Administrator every one, but opening one, its message
// included, is the team's members' alone (ADR 0109).
import type { Author } from "@poc/db";
import { offsetOf, pageSize, pagesOf, shownPage } from "@poc/db";
import { type Asker, platform } from "@poc/fga";
import { listCache } from "@poc/fga/server";
import { type Change, type ChangeFields, readHistory } from "@poc/history";
import type { Kysely } from "kysely";

import type { DB } from "../../db/types.ts";
import { receivingSide } from "../lib/downloads.ts";
import type { FileKind } from "../lib/file-kinds.ts";
import { isRecallable, type RecallReason } from "../lib/recalling.ts";
import type {
  CounterpartyRef,
  FileRefusal,
  TransferDirection,
  TransferStatus,
} from "../lib/transfers.ts";
import { downloadRefusal } from "./download-access.server.ts";
import {
  collectedAt,
  type Download,
  readDownloads,
} from "./downloads.server.ts";
import { openTeams } from "./giving-team.server.ts";
import { snapshot } from "./snapshot.server.ts";
import { transferRecord } from "./transfer-history.server.ts";
import { isHiddenFrom, isSeenBy, seenBy } from "./visibility.server.ts";

/** Another App's record a Transfer names, by its name in Files' Copy. */
export interface Named {
  id: string;
  name: string;
}

/** A Transfer as a list shows it. */
export interface TransferListing {
  id: string;
  direction: TransferDirection;
  status: TransferStatus;
  /** `null` once it's Erased, or hidden from the User, by `isHiddenFrom`. */
  title: string | null;
  /** Whether the side it's to has downloaded any of it. */
  collected: boolean;
  counterparty: CounterpartyRef & { name: string };
  legalEntity: Named | null;
  /** The Operations team that sees it now, or `null` until it has one. */
  operationsTeam: Named | null;
  sentAt: Date;
  /** The last day it can be downloaded, `YYYY-MM-DD`. */
  expiresOn: string;
}

export interface TransferPage {
  transfers: TransferListing[];
  page: number;
  pages: number;
}

/** One of a Transfer's files, as its page shows it. */
export interface TransferFile {
  id: string;
  /** Its name, `null` once it's Erased, and size in bytes, both once hidden. */
  name: string | null;
  size: number | null;
  kind: FileKind;
  /** Why it had its Transfer Refused, if it did. */
  refusal: FileRefusal | null;
  /** The malware's name, in an infected file. */
  malware: string | null;
  /** When the side it's to first downloaded it, if it has. */
  collectedAt: Date | null;
}

/** A Change to a Transfer, with the name of the team it was given to, if any. */
export interface TransferChange extends Change {
  givenTo?: string;
}

/** Why a sending side took a Transfer back. */
export interface Recall {
  reason: RecallReason;
  note: string | null;
}

/** A Transfer as its page shows it. */
export interface Transfer extends TransferListing {
  sentBy: Author;
  /** Whether the User is in its team, and so may open it. */
  opens: boolean;
  /** Its message, if it has one and the User may open it. */
  message: string | null;
  /**
   * The File request it answers, by its title unless that was erased, if
   * there is one that whoever sees this Transfer sees too.
   */
  fileRequest: { id: string; title: string | null } | null;
  /** Why it was recalled, if it was and the User may know. */
  recall: Recall | null;
  /** Whether the User may recall it now. */
  recallable: boolean;
  /** Why it was Erased, if it was: for our staff alone. */
  eraseReason: string | null;
  /** Whether the User may Erase it: an Administrator, unless it is already. */
  erasable: boolean;
  files: TransferFile[];
  /** Whether the User may download them now. */
  downloadable: boolean;
  /** Every Download of them, newest first: only our side's once it's hidden. */
  downloads: Download[];
  /** Its History, newest first. */
  changes: TransferChange[];
  /**
   * The Operations teams the User may give it to, by name, or `null` when
   * they may not: only an Administrator may, and only one with no Legal
   * Entity.
   */
  teamChoices: Named[] | null;
}

/** Every Transfer, with the names its Copies give the records it's about. */
export const transferRows = (db: Kysely<DB>) =>
  db
    .selectFrom("transfers")
    .leftJoin(
      "legalEntityCopies",
      "legalEntityCopies.id",
      "transfers.legalEntityId",
    )
    // Its Legal Entity's team now, whichever it was when it was sent.
    .leftJoin("operationsTeamCopies", (join) =>
      join.on((eb) =>
        eb(
          "operationsTeamCopies.id",
          "=",
          eb.fn.coalesce(
            "legalEntityCopies.operationsTeamId",
            "transfers.operationsTeamId",
          ),
        ),
      ),
    )
    .leftJoin("payrollProviderCopies", (join) =>
      join
        .onRef("payrollProviderCopies.id", "=", "transfers.counterpartyId")
        .on("transfers.counterpartyType", "=", "payroll_provider"),
    )
    .select((eb) => [
      "transfers.id",
      "transfers.direction",
      "transfers.status",
      "transfers.title",
      "transfers.message",
      "transfers.counterpartyType",
      "transfers.counterpartyId",
      "transfers.legalEntityId",
      "transfers.sentBy",
      "transfers.sentAt",
      "transfers.expiresOn",
      "transfers.availableAt",
      "transfers.fileRequestId",
      "transfers.recallReason",
      "transfers.recallNote",
      "transfers.eraseReason",
      "transfers.erasedFrom",
      "legalEntityCopies.legalName",
      "operationsTeamCopies.name as operationsTeamName",
      "payrollProviderCopies.country as providerCountry",
      "payrollProviderCopies.overseasBasisCountry",
      "payrollProviderCopies.overseasBasisReviewDate",
      eb.fn
        .coalesce(
          "legalEntityCopies.operationsTeamId",
          "transfers.operationsTeamId",
        )
        .as("teamId"),
      eb
        .case("transfers.counterpartyType")
        .when("payroll_provider")
        .then(eb.ref("payrollProviderCopies.name"))
        .when("account")
        .then(
          eb
            .selectFrom("accountCopies")
            .select("name")
            .whereRef("id", "=", "transfers.counterpartyId"),
        )
        .when("worker")
        .then(
          eb
            .selectFrom("workerCopies")
            .select("name")
            .whereRef("id", "=", "transfers.counterpartyId"),
        )
        .end()
        .as("counterpartyName"),
      eb
        .exists(
          eb
            .selectFrom("downloads")
            .innerJoin("transferFiles", "transferFiles.id", "downloads.fileId")
            .select("downloads.id")
            .whereRef("transferFiles.transferId", "=", "transfers.id")
            .where(
              "downloads.side",
              "=",
              eb
                .case("transfers.direction")
                .when("out")
                .then(receivingSide("out"))
                .else(receivingSide("in"))
                .end(),
            ),
        )
        .as("collected"),
    ]);

type TransferRow = Awaited<
  ReturnType<ReturnType<typeof transferRows>["executeTakeFirstOrThrow"]>
>;

/** A Copy may not have arrived yet: its id stands in for its name. */
const named = (id: string | null, name: string | null): Named | null =>
  id === null ? null : { id, name: name ?? id };

/** Why `row` was recalled, if it was: for its sending side and Administrators. */
export const recallOf = ({
  recallReason: reason,
  recallNote: note,
}: Pick<TransferRow, "recallReason" | "recallNote">): Recall | null =>
  reason && { reason, note };

/** What a list shows of `row`, `hidden` when what it held is from the User. */
const listingOf = (row: TransferRow, hidden: boolean): TransferListing => ({
  id: row.id,
  direction: row.direction,
  status: row.status,
  title: hidden ? null : row.title,
  collected: Boolean(row.collected),
  counterparty: {
    type: row.counterpartyType,
    id: row.counterpartyId,
    name: row.counterpartyName ?? row.counterpartyId,
  },
  legalEntity: named(row.legalEntityId, row.legalName),
  operationsTeam: named(row.teamId, row.operationsTeamName),
  sentAt: row.sentAt,
  expiresOn: row.expiresOn,
});

/** Page `page` of the Transfers `asker`'s User may see, newest first. */
export async function listTransfers(
  db: Kysely<DB>,
  asker: Asker,
  page: number,
): Promise<TransferPage> {
  const teams = await asker.listViewable("operations_team", listCache(db));
  const seen = db
    .selectFrom(
      transferRows(db)
        // Nobody on our side learns of one sent to us until it's Available,
        // or Refused.
        .$if(teams !== "all", (q) => q.where(seenBy("operations_team")))
        .as("transfer"),
    )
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
    .orderBy("sentAt", "desc")
    .orderBy("id", "desc")
    .limit(pageSize)
    .offset(offsetOf(shown, pageSize))
    .execute();
  return {
    transfers: rows.map((row) =>
      // "all" is an Administrator's, who sees every one whole.
      listingOf(row, teams !== "all" && isHiddenFrom(row, "operations_team")),
    ),
    page: shown,
    pages,
  };
}

/**
 * Whether the User is our staff to Files: an Administrator, or a member of
 * any Operations team.
 */
export async function isStaff(db: Kysely<DB>, asker: Asker): Promise<boolean> {
  const teams = await asker.listViewable("operations_team", listCache(db));
  return teams === "all" || teams.length > 0;
}

/**
 * The Transfer `id`, or `undefined` when there's none or `asker`'s User may
 * not see it.
 */
export async function readTransfer(
  db: Kysely<DB>,
  asker: Asker,
  id: string,
): Promise<Transfer | undefined> {
  const asked = await db
    .selectFrom(transferRows(db).where("transfers.id", "=", id).as("transfer"))
    .select("teamId")
    .executeTakeFirst();
  if (!asked) return undefined;
  const administrator = await asker.check(platform, "administrator");
  const {
    can_view: sees,
    can_exchange_files: opens,
    can_recall_files: recalls,
  } = asked.teamId
    ? await asker.can(`operations_team:${asked.teamId}`, [
        "can_view",
        "can_exchange_files",
        "can_recall_files",
      ])
    : {
        can_view: administrator,
        can_exchange_files: false,
        can_recall_files: administrator,
      };
  if (!sees) return undefined;
  return snapshot(db, (trx) =>
    readSeen(trx, id, {
      teamId: asked.teamId,
      administrator,
      opens,
      recalls,
    }),
  );
}

/**
 * The Transfer `id`, for someone who may see what `teamId` has, or
 * `undefined` when it has gone to another team since they were asked about.
 */
async function readSeen(
  db: Kysely<DB>,
  id: string,
  {
    teamId,
    administrator,
    opens,
    recalls,
  }: {
    teamId: string | null;
    administrator: boolean;
    opens: boolean;
    recalls: boolean;
  },
): Promise<Transfer | undefined> {
  const row = await transferRows(db)
    .where("transfers.id", "=", id)
    .executeTakeFirst();
  if (!row || row.teamId !== teamId) return undefined;
  if (!administrator && !isSeenBy(row, "operations_team")) return undefined;
  const hidden = !administrator && isHiddenFrom(row, "operations_team");
  const files = await db
    .selectFrom("transferFiles")
    .select(["id", "name", "kind", "size", "refusal", "malware"])
    .where("transferId", "=", id)
    .orderBy("position")
    .execute();
  const collected = await collectedAt(db, row);
  const { changes } = await readHistory(db, {
    record: transferRecord,
    id,
    // Every one: a Transfer moves only a few times.
    size: 100,
  });
  const downloads = await readDownloads(db, id, {
    side: "operations_team",
    administrator,
  });
  const told = await withTeams(db, changes);
  return {
    ...listingOf(row, hidden),
    sentBy: row.sentBy,
    opens,
    fileRequest: await answeredBy(db, row, administrator),
    message: opens && !hidden ? row.message : null,
    recall: hidden ? null : recallOf(row),
    recallable: recalls && row.direction === "out" && isRecallable(row.status),
    eraseReason: row.eraseReason,
    erasable: administrator && row.status !== "erased",
    files: files.map((file) => ({
      ...file,
      ...(hidden && { name: null, size: null, malware: null }),
      collectedAt: collected.get(file.id) ?? null,
    })),
    downloadable: !downloadRefusal(row, "operations_team", opens),
    downloads: hidden
      ? downloads.filter(({ side }) => side === "operations_team")
      : downloads,
    changes: hidden ? told.map(withoutWhatItHeld) : told,
    teamChoices:
      administrator && row.legalEntityId === null ? await openTeams(db) : null,
  };
}

/**
 * The File request `transfer` answers, unless it's another team's: one with
 * no Legal Entity stays where it was asked when its answer is given away.
 */
async function answeredBy(
  db: Kysely<DB>,
  { fileRequestId, teamId }: TransferRow,
  administrator: boolean,
): Promise<Transfer["fileRequest"]> {
  if (fileRequestId === null) return null;
  const request = await db
    .selectFrom("fileRequests")
    .leftJoin(
      "legalEntityCopies",
      "legalEntityCopies.id",
      "fileRequests.legalEntityId",
    )
    .select((eb) => [
      "fileRequests.id",
      "fileRequests.title",
      eb.fn
        .coalesce(
          "legalEntityCopies.operationsTeamId",
          "fileRequests.operationsTeamId",
        )
        .as("teamId"),
    ])
    .where("fileRequests.id", "=", fileRequestId)
    .executeTakeFirst();
  return request && (administrator || request.teamId === teamId)
    ? { id: request.id, title: request.title }
    : null;
}

/** What a Change still tells the side a Transfer is hidden from. */
const toldWhenHidden = ["status", "direction", "operationsTeamId"];

/**
 * `change` without the title and file names it holds, or a reason. It keeps
 * what's listed, so that nothing a Change holds later is told by mistake.
 */
function withoutWhatItHeld(change: TransferChange): TransferChange {
  const { before, after } = change;
  const left = (fields: ChangeFields) =>
    Object.fromEntries(
      Object.entries(fields).filter(([field]) =>
        toldWhenHidden.includes(field),
      ),
    );
  return {
    ...change,
    before: before && left(before),
    after: left(after),
    reason: undefined,
  };
}

/** `changes`, each that gave it to a team with that team's name now. */
async function withTeams(
  db: Kysely<DB>,
  changes: readonly Change[],
): Promise<TransferChange[]> {
  const given = ({ kind, after }: Change) =>
    kind === "edited" && typeof after.operationsTeamId === "string"
      ? after.operationsTeamId
      : undefined;
  const ids = changes.flatMap((change) => given(change) ?? []);
  if (ids.length === 0) return [...changes];
  const teams = await db
    .selectFrom("operationsTeamCopies")
    .select(["id", "name"])
    .where("id", "in", ids)
    .execute();
  return changes.map((change) => {
    const id = given(change);
    return id === undefined
      ? change
      : {
          ...change,
          givenTo: teams.find((team) => team.id === id)?.name ?? id,
        };
  });
}
