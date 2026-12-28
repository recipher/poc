// Reading Transfers as our staff. An Operations team member sees their
// teams', and an Administrator every one, but opening one, its message
// included, is the team's members' alone (ADR 0109).
import type { Author } from "@poc/db";
import { type Asker, platform, type UserLister } from "@poc/fga";
import { listCache } from "@poc/fga/server";
import { type Change, type ChangeFields, readHistory } from "@poc/history";
import type { ExpressionBuilder, Kysely } from "kysely";

import type { DB } from "../../db/types.ts";
import { receivingSide } from "../lib/downloads.ts";
import type { FileKind } from "../lib/file-kinds.ts";
import { isReportable, type MistakeReason } from "../lib/mistakes.ts";
import { isRecallable, type RecallReason } from "../lib/recalling.ts";
import type {
  CounterpartyRef,
  FileRefusal,
  TransferDirection,
  TransferStatus,
} from "../lib/transfers.ts";
import {
  type CopiesAnswer,
  copyHolders,
  isAsked,
  reachable,
  type ReachableHolder,
} from "./deleting-copies.server.ts";
import { downloadRefusal } from "./download-access.server.ts";
import {
  collectedAt,
  type Download,
  readDownloads,
} from "./downloads.server.ts";
import { openTeams } from "./giving-team.server.ts";
import { type Report, reportsOf } from "./reports.server.ts";
import { snapshot } from "./snapshot.server.ts";
import { transferRecord } from "./transfer-history.server.ts";
import { isHiddenFrom, isReported, isSeenBy } from "./visibility.server.ts";

/** Another App's record a Transfer names, by its name in Files' Copy. */
export interface Named {
  id: string;
  name: string;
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

/** That a sending side said it was a mistake, and why. */
export interface Misdelivery {
  reason: MistakeReason;
  /** Only on one marked after it had ended: a recall has its own. */
  note: string | null;
  at: Date;
  by: Author;
}

/** A Transfer as its page shows it. */
export interface Transfer {
  id: string;
  direction: TransferDirection;
  status: TransferStatus;
  /** `null` once it's hidden from the User, as `isHiddenFrom` says. */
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
  /** Whether the User may recall it now: one that's Reported is answered. */
  recallable: boolean;
  /** Whether it's Reported, and so waits for its sending side. */
  reported: boolean;
  /** Whether the User may say it isn't for them. */
  reportable: boolean;
  /** Whether the User may answer that it was right, or a mistake. */
  answerable: boolean;
  /** Whether the User may say that it was a mistake, now that it has ended. */
  markable: boolean;
  /**
   * Each time its receiving side has said it isn't for them, newest first:
   * none once it's hidden, as what they wrote may say what it held.
   */
  reports: Report[];
  /** What's known of it as a Misdelivery, if it is one and the User may know. */
  misdelivery: Misdelivery | null;
  /**
   * Who downloaded a Misdelivery, and what's become of their copies, for its
   * sending side and Administrators. Only an Administrator has the notes.
   */
  copies: ReachableHolder[] | null;
  /** Whether the User may settle someone's copies: an Administrator. */
  settles: boolean;
  /** What the User has said of their own copies, if they've any to delete. */
  ownCopies: { answer: CopiesAnswer | null } | null;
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

/** Whether a Transfer is Collected, for a query of `transfers`. */
export const collected = (eb: ExpressionBuilder<DB, "transfers">) =>
  eb.exists(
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
  );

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
      "transfers.reportedAt",
      "transfers.misdeliveryAt",
      "transfers.misdeliveryBy",
      "transfers.misdeliveryReason",
      "transfers.misdeliveryNote",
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
      collected(eb).as("collected"),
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

/** That `row` is a Misdelivery, if it is: for those `recallOf` is for. */
export const misdeliveryOf = ({
  misdeliveryAt: at,
  misdeliveryBy: by,
  misdeliveryReason: reason,
  misdeliveryNote: note,
}: Pick<
  TransferRow,
  "misdeliveryAt" | "misdeliveryBy" | "misdeliveryReason" | "misdeliveryNote"
>): Misdelivery | null => at && { reason: reason!, note, at, by: by! };

/** Whether someone on its receiving side may say `row` isn't for them. */
export const canReport = (
  row: Pick<TransferRow, "status" | "reportedAt" | "misdeliveryAt">,
): boolean =>
  isReportable(row.status) && !isReported(row) && row.misdeliveryAt === null;

/** Whether someone who may recall `row` may still say it was a mistake. */
export const canMark = (
  row: Pick<
    TransferRow,
    "status" | "reportedAt" | "availableAt" | "misdeliveryAt"
  >,
): boolean =>
  row.availableAt !== null &&
  row.misdeliveryAt === null &&
  !isRecallable(row.status) &&
  !isReported(row);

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
  { db, asker, lister }: { db: Kysely<DB>; asker: Asker; lister: UserLister },
  userId: string,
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
  const transfer = await snapshot(db, (trx) =>
    readSeen(trx, id, {
      userId,
      teamId: asked.teamId,
      administrator,
      opens,
      recalls,
    }),
  );
  if (!transfer?.copies) return transfer;
  // Asked once nothing is held in the database, as FGA may take a while.
  const { direction, counterparty, copies: holders } = transfer;
  const [copies] = await reachable(db, lister, [
    { sides: { direction, teamId: asked.teamId, counterparty }, holders },
  ]);
  return { ...transfer, copies: copies! };
}

/**
 * The Transfer `id`, for someone who may see what `teamId` has, or
 * `undefined` when it has gone to another team since they were asked about.
 */
async function readSeen(
  db: Kysely<DB>,
  id: string,
  {
    userId,
    teamId,
    administrator,
    opens,
    recalls,
  }: {
    userId: string;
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
  const reported = isReported(row);
  const ours = row.direction === "out";
  const holders = row.misdeliveryAt
    ? (await copyHolders(db, [id])).get(id)!
    : null;
  const own =
    !ours && opens && holders?.find(({ person }) => person.id === userId);
  return {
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
    sentBy: row.sentBy,
    opens,
    fileRequest: await answeredBy(db, row, administrator),
    message: opens && !hidden ? row.message : null,
    recall: hidden ? null : recallOf(row),
    recallable: recalls && ours && isRecallable(row.status) && !reported,
    reported,
    reportable: opens && !ours && canReport(row),
    answerable: recalls && ours && reported,
    markable: recalls && ours && canMark(row),
    reports: hidden ? [] : (await reportsOf(db, [id])).get(id)!,
    misdelivery: hidden ? null : misdeliveryOf(row),
    copies:
      holders && (ours || administrator)
        ? holders.map(({ person, answer, settled }) => ({
            person,
            answer: answer && {
              ...answer,
              note: administrator ? answer.note : null,
            },
            settled: settled && {
              ...settled,
              note: administrator ? settled.note : null,
            },
            // Until `readTransfer` asks FGA.
            contact: null,
          }))
        : null,
    settles: administrator,
    ownCopies: own && isAsked(own) ? { answer: own.answer } : null,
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
    changes: hidden ? told.flatMap(withoutWhatItHeld) : told,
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
const toldWhenHidden = ["status", "direction", "operationsTeamId", "reported"];

/**
 * `change` without the title and file names it holds, or a reason. It keeps
 * what's listed, so that nothing a Change holds later is told by mistake.
 * That it's a Misdelivery would tell why it was recalled, so that is never
 * said: a Change that says nothing else isn't there.
 */
function withoutWhatItHeld(change: TransferChange): TransferChange[] {
  const { before, after } = change;
  // Its answer, that it was a mistake, would say so too.
  const told = after.misdelivery
    ? toldWhenHidden.filter((field) => field !== "reported")
    : toldWhenHidden;
  const left = (fields: ChangeFields) =>
    Object.fromEntries(
      Object.entries(fields).filter(([field]) => told.includes(field)),
    );
  if (Object.keys(left(after)).length === 0) return [];
  return [
    {
      ...change,
      before: before && left(before),
      after: left(after),
      reason: undefined,
    },
  ];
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
