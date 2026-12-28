// Files' data (the seam every loader and action reads and writes through):
// `createFilesData`, for one request's User, set on `filesDataContext` by the
// root's middleware. Each area's own module does the work.
import type { FilesSummary } from "@poc/tools/files-home";
import { type Author, authorOf, type Result } from "@poc/db";
import type { FilesEvent } from "@poc/events";
import { drainAfterWrite, type Publisher } from "@poc/events/server";
import type { Asker, UserLister } from "@poc/fga";
import type { Kysely } from "kysely";
import { createContext } from "react-router";

import type { DB } from "../../db/types.ts";
import type { DownloadRefusal } from "../lib/downloads.ts";
import type { EraseRefusal } from "../lib/erasing.ts";
import type {
  AskRequest,
  FileRequestRefusal,
  FileRequestStatus,
  Wanted,
} from "../lib/file-requests.ts";
import type { GiveTeamRefusal } from "../lib/giving-team.ts";
import type { MistakeRefusal, MistakeRequest } from "../lib/mistakes.ts";
import type { RecallRefusal, RecallRequest } from "../lib/recalling.ts";
import type {
  ReviewRequest,
  SendRefusal,
  SendRequest,
  UploadRequest,
} from "../lib/sending.ts";
import type { ToDoGroup } from "../lib/to-do.ts";
import type { CounterpartyRef, TransferDirection } from "../lib/transfers.ts";
import { isAdministrator } from "./administrator.server.ts";
import type { Checks } from "./checks.server.ts";
import type { Counterparty } from "./connected.server.ts";
import {
  type CounterpartyPage,
  readCounterparty,
} from "./counterparty-page.server.ts";
import {
  eraseFileRequestTitle,
  eraseTransfer,
  type Eraser,
} from "./erasing.server.ts";
import {
  type Download,
  downloadFile,
  type DownloadRequest,
  type RequestedFrom,
} from "./downloads.server.ts";
import {
  type Everything,
  type EverythingAsked,
  listEverything,
} from "./everything.server.ts";
import {
  askForFiles,
  type FileRequest,
  readFileRequest,
  updateFileRequest,
} from "./file-requests.server.ts";
import {
  findFileRequests,
  findTransfers,
  type FileRequestsAsked,
  type Found,
  type FoundFileRequest,
  type FoundTransfer,
  type TransfersAsked,
} from "./finding.server.ts";
import type { FileStorage, SignedUpload } from "./file-storage.server.ts";
import { giveTransferTeam } from "./giving-team.server.ts";
import { listOwnCopies, type OwnCopies } from "./own-copies.server.ts";
import { countForHome } from "./home-counts.server.ts";
import {
  listOwnFileRequests,
  type OwnFileRequest,
  type OwnFileRequestPage,
  readOwnFileRequest,
} from "./own-file-requests.server.ts";
import {
  listOwnCounterparties,
  type OwnCounterparty,
} from "./own-side.server.ts";
import {
  listOwnTransfers,
  type OwnTransfer,
  type OwnTransferPage,
} from "./own-transfers.server.ts";
import {
  findPeople,
  type PersonDownloads,
  personDownloads,
  type PersonDownloadsRequest,
} from "./person-downloads.server.ts";
import { recallTransfer } from "./recalling.server.ts";
import type { Sender } from "./recipient.server.ts";
import { type Review, reviewTransfer } from "./review.server.ts";
import {
  listCounterparties,
  listLegalEntities,
  listOperationsTeams,
  listWithoutLegalEntity,
} from "./send-choices.server.ts";
import { listToUsChoices, type ToUsChoice } from "./sending-to-us.server.ts";
import { sendTransfer, signUpload } from "./sending.server.ts";
import type {
  CopiesAnswer,
  ReachableHolder,
} from "./deleting-copies.server.ts";
import {
  listMisdeliveries,
  type Misdelivery,
  type MisdeliveryPage,
  readMisdelivery,
} from "./misdeliveries.server.ts";
import type { Named } from "./named.server.ts";
import { sayOf } from "./mistakes.server.ts";
import type { StoredFiles } from "./stored-files.server.ts";
import { type Mistake, readToDo, type ToDo } from "./to-do.server.ts";
import {
  isStaff,
  readTransfer,
  type Transfer,
} from "./transfer-reads.server.ts";

export type {
  CopiesAnswer,
  Counterparty,
  CounterpartyPage,
  Download,
  Everything,
  FileRequest,
  FoundFileRequest,
  FoundTransfer,
  RequestedFrom,
  Misdelivery,
  MisdeliveryPage,
  Mistake,
  Named,
  OwnCopies,
  OwnCounterparty,
  OwnFileRequest,
  OwnFileRequestPage,
  OwnTransfer,
  OwnTransferPage,
  PersonDownloads,
  ReachableHolder,
  Review,
  SignedUpload,
  ToDo,
  ToUsChoice,
  Transfer,
};
export type { Entry } from "./entries.server.ts";
export type { FilterOption } from "./everything.server.ts";

export interface FilesData {
  /**
   * Whether the User is our staff to Files: an Administrator, or a member of
   * any Operations team. They may be a Counterparty's too.
   */
  isStaff(): Promise<boolean>;
  /**
   * The Counterparties the User exchanges files for, as one of their people,
   * by name. The rest of what's `Own` or `ToUs` is about these alone.
   */
  listOwnCounterparties(): Promise<OwnCounterparty[]>;
  /**
   * Page `page` of the Transfers those Counterparties sent us (`in`), or were
   * sent (`out`), newest first, as they may see them.
   */
  listOwnTransfers(
    direction: TransferDirection,
    page?: number,
  ): Promise<OwnTransferPage>;
  /**
   * What those Counterparties were sent by mistake that the User downloaded,
   * and hasn't yet confirmed they deleted, the latest first.
   */
  listOwnCopies(): Promise<OwnCopies[]>;
  /**
   * Page `page` of the Open File requests asked of those Counterparties, the
   * soonest due first.
   */
  listOwnFileRequests(page?: number): Promise<OwnFileRequestPage>;
  /**
   * One of them, to be answered, or `undefined` when it's closed, or isn't
   * asked of any of those Counterparties.
   */
  readOwnFileRequest(id: string): Promise<OwnFileRequest | undefined>;
  /** What each of those Counterparties may send us, and about what. */
  listToUsChoices(): Promise<ToUsChoice[]>;
  /**
   * What needs doing by the User, each group at the page asked for: their
   * Operations teams' work, and what only an Administrator can do.
   */
  readToDo(pages?: Partial<Record<ToDoGroup, number>>): Promise<ToDo>;
  /**
   * What waits for the User, as numbers alone, for Home: of the Accounts they
   * exchange files for, only `account`'s files and File requests, if given.
   */
  countForHome(account: string | null): Promise<FilesSummary>;
  /**
   * A page of the Transfers and File requests the User may see, newest
   * first: their Operations teams', or every one for an Administrator.
   */
  listEverything(asked?: EverythingAsked): Promise<Everything>;
  /**
   * A page of every Transfer the User's own pages show them, whichever side
   * of it they're on, newest first, with nothing of what was in one: for
   * the Tools.
   */
  findTransfers(asked?: TransfersAsked): Promise<Found<FoundTransfer>>;
  /**
   * The same of File requests, the Open ones first and then the soonest due.
   */
  findFileRequests(asked?: FileRequestsAsked): Promise<Found<FoundFileRequest>>;
  /**
   * One Counterparty and page `page` of everything exchanged with it, or
   * `undefined` when the User may see nothing that was.
   */
  readCounterparty(
    counterparty: CounterpartyRef,
    page?: number,
  ): Promise<CounterpartyPage | undefined>;
  /**
   * The Transfer `id`, or `undefined` when there's none or the User may not
   * see it. Its message is only for its team's members.
   */
  readTransfer(id: string): Promise<Transfer | undefined>;
  /**
   * The File request `id`, or `undefined` when there's none or the User may
   * not see it.
   */
  readFileRequest(id: string): Promise<FileRequest | undefined>;
  /**
   * Asks a Counterparty for files, as a member of the Operations team, and
   * resolves to the File request's id.
   */
  askForFiles(request: AskRequest): Promise<Result<string, FileRequestRefusal>>;
  /** Corrects what an Open File request asks for, as one of its team. */
  editFileRequest(
    id: string,
    wanted: Wanted,
  ): Promise<Result<undefined, FileRequestRefusal>>;
  /** Completes or cancels an Open File request, as one of its team. */
  closeFileRequest(
    id: string,
    closeAs: Exclude<FileRequestStatus, "open">,
  ): Promise<Result<undefined, FileRequestRefusal>>;
  /**
   * The Legal Entities the User may send about, by name: none unless they're
   * a member of an Operations team, whoever else they are.
   */
  listLegalEntities(): Promise<Named[]>;
  /** Whom the User may send to about a Legal Entity, by name. */
  listCounterparties(legalEntityId: string): Promise<Counterparty[]>;
  /**
   * The Operations teams the User may send as, by name: those they're a
   * member of, none Archived.
   */
  listOperationsTeams(): Promise<Named[]>;
  /**
   * The Workers and Accounts Connected to no Legal Entity, by name, whom a
   * member of any Operations team may send to as that team.
   */
  listWithoutLegalEntity(): Promise<Counterparty[]>;
  /**
   * What to look at before sending: who could open it, and what to be
   * warned of. Refuses whom Send would.
   */
  review(request: ReviewRequest): Promise<Result<Review, SendRefusal>>;
  /** A link to upload one file by, if it and its recipient are allowed. */
  signUpload(
    request: UploadRequest,
  ): Promise<Result<SignedUpload, SendRefusal>>;
  /**
   * Sends a Transfer of files already uploaded, as our staff, or, `from` a
   * Counterparty, or in answer to a File request, as one of its people: checks everything again, makes it,
   * Checking, and resolves to its id.
   */
  send(request: SendRequest): Promise<Result<string, SendRefusal>>;
  /**
   * Gives the Transfer `id`, which has no Legal Entity, to an Operations
   * team, as an Administrator, whether or not it has one.
   */
  giveTeam(
    id: string,
    operationsTeamId: string,
  ): Promise<Result<undefined, GiveTeamRefusal>>;
  /**
   * Takes back the Transfer `id`, which is Checking or Available, as the side
   * that sent it, for a reason: deletes its files and message at once. An
   * Administrator may recall what our side sent.
   */
  recall(
    id: string,
    request: RecallRequest,
  ): Promise<Result<undefined, RecallRefusal>>;
  /**
   * Erases the Transfer `id` for good, whichever side sent it and whatever
   * its status, as an Administrator, for a reason only our staff see: its
   * files, message, title and file names go at once, from History too.
   */
  eraseTransfer(
    id: string,
    reason: string,
  ): Promise<Result<undefined, EraseRefusal>>;
  /**
   * Erases the title of the File request `id`, once it's Completed or
   * Cancelled, from its History too, as an Administrator, for a reason.
   */
  eraseFileRequestTitle(
    id: string,
    reason: string,
  ): Promise<Result<undefined, EraseRefusal>>;
  /**
   * Puts a mistake right about the Transfer `id`, as one side of it: says it
   * isn't for them, answers that it was right, or was a mistake, which hides
   * what it held, or says what became of copies the User downloaded. An
   * Administrator settles someone else's copies as themselves.
   */
  sayOf(
    id: string,
    request: MistakeRequest,
  ): Promise<Result<undefined, MistakeRefusal>>;
  /**
   * Hands the User one file, as a side they're on: keeps the Download, asked
   * for `from` there, then resolves to a 60-second link that saves it. Never
   * log, keep or show the link. Throws when the Download can't be kept.
   */
  download(
    request: DownloadRequest,
    from: RequestedFrom,
  ): Promise<Result<string, DownloadRefusal>>;
  /**
   * Page `page` of every Misdelivery, whichever side sent it, the latest
   * first, for an Administrator alone.
   */
  listMisdeliveries(
    page?: number,
  ): Promise<Result<MisdeliveryPage, "notPermitted">>;
  /**
   * What's known of the Misdelivery `id`, for a report of the breach, or
   * `undefined` when it isn't one: for an Administrator alone.
   */
  readMisdelivery(
    id: string,
  ): Promise<Result<Misdelivery | undefined, "notPermitted">>;
  /** Whether the User is an Administrator, who may look someone up. */
  isAdministrator(): Promise<boolean>;
  /**
   * Everyone who has used Files under `email`, now or before, by their name
   * and email now: usually one, as an email can pass to someone else.
   */
  findPeople(email: string): Promise<Result<Author[], "notPermitted">>;
  /**
   * A page of one person's Downloads, of any Transfer, or `undefined` when
   * Files knows nobody by that id.
   */
  personDownloads(
    request: PersonDownloadsRequest,
  ): Promise<Result<PersonDownloads | undefined, "notPermitted">>;
}

/** The request's Files data, set by the root's middleware. */
export const filesDataContext = createContext<FilesData>();

/**
 * Files' data, read and written as `user` and asked of FGA through `asker`,
 * the request's User's (ADR 0036), with its files in `storage`, deleted
 * through `stored`, who holds a relation asked of `lister`, and what's sent
 * checked through `checks`. Only erasing connects to `erasureDb`. Each write's
 * Events go to `publisher` once it commits (ADR 0117). Each throws
 * `FgaUnavailable` when FGA doesn't answer, never a "no".
 */
export function createFilesData(
  db: Kysely<DB>,
  {
    user,
    asker,
    lister,
    storage,
    stored,
    checks,
    erasureDb,
    publisher,
  }: {
    user: Author;
    asker: Asker;
    lister: UserLister;
    storage: FileStorage;
    stored: Pick<StoredFiles, "delete">;
    checks: Checks;
    /** The database as `files_erasure`. */
    erasureDb: Eraser["erasureDb"];
    publisher: Publisher<FilesEvent>;
  },
): FilesData {
  const sender: Sender = {
    db,
    author: authorOf(user),
    asker,
    lister,
    storage,
    checks,
  };
  // Asked of FGA once a request, however many loaders need it.
  let own: Promise<OwnCounterparty[]> | undefined;
  const ownCounterparties = () => (own ??= listOwnCounterparties(db, asker));
  /** `write`'s answer, once the Events it left in the outbox have gone. */
  const announced = async <T, F extends string>(
    write: Promise<Result<T, F>>,
  ) => {
    const written = await write;
    if (written.ok) await drainAfterWrite(db, publisher);
    return written;
  };
  return {
    isStaff: () => isStaff(db, asker),
    listOwnCounterparties: ownCounterparties,
    listOwnTransfers: async (direction, page = 1) =>
      listOwnTransfers(db, await ownCounterparties(), user.id, direction, page),
    listOwnCopies: async () =>
      listOwnCopies(db, await ownCounterparties(), user.id),
    listOwnFileRequests: async (page = 1) =>
      listOwnFileRequests(db, await ownCounterparties(), page),
    readOwnFileRequest: async (id) =>
      readOwnFileRequest(db, await ownCounterparties(), id),
    listToUsChoices: async () => listToUsChoices(db, await ownCounterparties()),
    readToDo: (pages = {}) => readToDo(db, asker, user.id, pages),
    countForHome: async (account) =>
      countForHome(db, asker, {
        userId: user.id,
        own: await ownCounterparties(),
        account,
      }),
    listEverything: (asked = {}) => listEverything(db, asker, asked),
    findTransfers: async (asked = {}) =>
      findTransfers(db, asker, await ownCounterparties(), asked),
    findFileRequests: async (asked = {}) =>
      findFileRequests(db, asker, await ownCounterparties(), asked),
    readCounterparty: (counterparty, page = 1) =>
      readCounterparty(sender, counterparty, page),
    readTransfer: (id) => readTransfer(sender, user.id, id),
    readFileRequest: (id) => readFileRequest(db, asker, id),
    askForFiles: (request) => announced(askForFiles(sender, request)),
    editFileRequest: (id, wanted) =>
      announced(updateFileRequest(sender, id, wanted)),
    closeFileRequest: (id, closeAs) =>
      announced(updateFileRequest(sender, id, { closeAs })),
    listLegalEntities: () => listLegalEntities(db, asker),
    listCounterparties: (legalEntityId) =>
      listCounterparties(db, asker, legalEntityId),
    listOperationsTeams: () => listOperationsTeams(db, asker),
    listWithoutLegalEntity: () => listWithoutLegalEntity(db, asker),
    review: (request) => reviewTransfer(sender, request),
    signUpload: (request) => signUpload(sender, request),
    send: (request) => announced(sendTransfer(sender, request)),
    giveTeam: (id, operationsTeamId) =>
      announced(giveTransferTeam(sender, id, operationsTeamId)),
    recall: (id, request) =>
      announced(recallTransfer({ ...sender, stored }, id, request)),
    eraseTransfer: (id, reason) =>
      announced(eraseTransfer({ ...sender, erasureDb, stored }, id, reason)),
    eraseFileRequestTitle: (id, reason) =>
      announced(eraseFileRequestTitle({ ...sender, erasureDb }, id, reason)),
    sayOf: (id, request) =>
      announced(sayOf({ ...sender, stored }, id, request)),
    download: (request, from) =>
      downloadFile({ ...sender, publisher }, request, from),
    listMisdeliveries: (page = 1) => listMisdeliveries(sender, page),
    readMisdelivery: (id) => readMisdelivery(sender, user.id, id),
    isAdministrator: () => isAdministrator(asker),
    findPeople: (email) => findPeople(db, asker, email),
    personDownloads: (request) => personDownloads(db, asker, request),
  };
}
