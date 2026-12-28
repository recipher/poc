// Reading Transfers as our staff. An Operations team member sees their
// teams', and an Administrator every one, but opening one, its message
// included, is the team's members' alone (ADR 0109).
import type { Author } from "@poc/db";
import { offsetOf, pageSize, pagesOf, shownPage } from "@poc/db";
import { type Asker, platform } from "@poc/fga";
import { listCache } from "@poc/fga/server";
import { type Change, readHistory } from "@poc/history";
import type { Kysely } from "kysely";

import type { DB } from "../../db/types.ts";
import { receivingSide } from "../lib/downloads.ts";
import type { FileKind } from "../lib/file-kinds.ts";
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
import { isSeenBy, seenBy } from "./visibility.server.ts";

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
  title: string;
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
  name: string;
  kind: FileKind;
  /** In bytes. */
  size: number;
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

/** A Transfer as its page shows it. */
export interface Transfer extends TransferListing {
  sentBy: Author;
  /** Whether the User is in its team, and so may open it. */
  opens: boolean;
  /** Its message, if it has one and the User may open it. */
  message: string | null;
  /**
   * The File request it answers, by its title, if there is one that whoever
   * sees this Transfer sees too.
   */
  fileRequest: { id: string; title: string } | null;
  files: TransferFile[];
  /** Whether the User may download them now. */
  downloadable: boolean;
  /** Every Download of them, newest first. */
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

const listingOf = (row: TransferRow): TransferListing => ({
  id: row.id,
  direction: row.direction,
  status: row.status,
  title: row.title,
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
  return { transfers: rows.map(listingOf), page: shown, pages };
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
  const { can_view: sees, can_exchange_files: opens } = asked.teamId
    ? await asker.can(`operations_team:${asked.teamId}`, [
        "can_view",
        "can_exchange_files",
      ])
    : { can_view: administrator, can_exchange_files: false };
  if (!sees) return undefined;
  return snapshot(db, (trx) =>
    readSeen(trx, id, { teamId: asked.teamId, administrator, opens }),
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
  }: { teamId: string | null; administrator: boolean; opens: boolean },
): Promise<Transfer | undefined> {
  const row = await transferRows(db)
    .where("transfers.id", "=", id)
    .executeTakeFirst();
  if (!row || row.teamId !== teamId) return undefined;
  if (!administrator && !isSeenBy(row, "operations_team")) return undefined;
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
  return {
    ...listingOf(row),
    sentBy: row.sentBy,
    opens,
    message: opens ? row.message : null,
    fileRequest: await answeredBy(db, row, administrator),
    files: files.map((file) => ({
      ...file,
      collectedAt: collected.get(file.id) ?? null,
    })),
    downloadable: !downloadRefusal(row, "operations_team", opens),
    downloads: await readDownloads(db, id, {
      side: "operations_team",
      administrator,
    }),
    changes: await withTeams(db, changes),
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
