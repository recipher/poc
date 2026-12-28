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
import type { FileKind } from "../lib/file-kinds.ts";
import type {
  CounterpartyRef,
  FileRefusal,
  TransferDirection,
  TransferStatus,
} from "../lib/transfers.ts";
import { transferRecord } from "./transfer-history.server.ts";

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
}

/** A Transfer as its page shows it. */
export interface Transfer extends TransferListing {
  sentBy: Author;
  /** Whether the User is in its team, and so may open it. */
  opens: boolean;
  /** Its message, if it has one and the User may open it. */
  message: string | null;
  files: TransferFile[];
  /** Its History, newest first. */
  changes: Change[];
}

/** Every Transfer, with the names its Copies give the records it's about. */
const transferRows = (db: Kysely<DB>) =>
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
      "legalEntityCopies.legalName",
      "operationsTeamCopies.name as operationsTeamName",
      eb.fn
        .coalesce(
          "legalEntityCopies.operationsTeamId",
          "transfers.operationsTeamId",
        )
        .as("teamId"),
      eb
        .case("transfers.counterpartyType")
        .when("payroll_provider")
        .then(
          eb
            .selectFrom("payrollProviderCopies")
            .select("name")
            .whereRef("id", "=", "transfers.counterpartyId"),
        )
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
    .selectFrom(transferRows(db).as("transfer"))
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
 * The Transfer `id`, or `undefined` when there's none or `asker`'s User may
 * not see it.
 */
export async function readTransfer(
  db: Kysely<DB>,
  asker: Asker,
  id: string,
): Promise<Transfer | undefined> {
  const row = await transferRows(db)
    .where("transfers.id", "=", id)
    .executeTakeFirst();
  if (!row) return undefined;
  const { can_view: sees, can_exchange_files: opens } = row.teamId
    ? await asker.can(`operations_team:${row.teamId}`, [
        "can_view",
        "can_exchange_files",
      ])
    : {
        can_view: await asker.check(platform, "administrator"),
        can_exchange_files: false,
      };
  if (!sees) return undefined;
  const files = await db
    .selectFrom("transferFiles")
    .select(["id", "name", "kind", "size", "refusal", "malware"])
    .where("transferId", "=", id)
    .orderBy("position")
    .execute();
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
    files,
    changes,
  };
}
