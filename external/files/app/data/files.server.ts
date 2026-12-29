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
  isStaff(): Promise<boolean>;
  listOwnCounterparties(): Promise<OwnCounterparty[]>;
  listOwnTransfers(
    direction: TransferDirection,
    page?: number,
  ): Promise<OwnTransferPage>;
  listOwnCopies(): Promise<OwnCopies[]>;
  listOwnFileRequests(page?: number): Promise<OwnFileRequestPage>;
  readOwnFileRequest(id: string): Promise<OwnFileRequest | undefined>;
  listToUsChoices(): Promise<ToUsChoice[]>;
  readToDo(pages?: Partial<Record<ToDoGroup, number>>): Promise<ToDo>;
  countForHome(account: string | null): Promise<FilesSummary>;
  listEverything(asked?: EverythingAsked): Promise<Everything>;
  findTransfers(asked?: TransfersAsked): Promise<Found<FoundTransfer>>;
  findFileRequests(asked?: FileRequestsAsked): Promise<Found<FoundFileRequest>>;
  readCounterparty(
    counterparty: CounterpartyRef,
    page?: number,
  ): Promise<CounterpartyPage | undefined>;
  readTransfer(id: string): Promise<Transfer | undefined>;
  readFileRequest(id: string): Promise<FileRequest | undefined>;
  askForFiles(request: AskRequest): Promise<Result<string, FileRequestRefusal>>;
  editFileRequest(
    id: string,
    wanted: Wanted,
  ): Promise<Result<undefined, FileRequestRefusal>>;
  closeFileRequest(
    id: string,
    closeAs: Exclude<FileRequestStatus, "open">,
  ): Promise<Result<undefined, FileRequestRefusal>>;
  listLegalEntities(): Promise<Named[]>;
  listCounterparties(legalEntityId: string): Promise<Counterparty[]>;
  listOperationsTeams(): Promise<Named[]>;
  listWithoutLegalEntity(): Promise<Counterparty[]>;
  review(request: ReviewRequest): Promise<Result<Review, SendRefusal>>;
  signUpload(
    request: UploadRequest,
  ): Promise<Result<SignedUpload, SendRefusal>>;
  send(request: SendRequest): Promise<Result<string, SendRefusal>>;
  giveTeam(
    id: string,
    operationsTeamId: string,
  ): Promise<Result<undefined, GiveTeamRefusal>>;
  recall(
    id: string,
    request: RecallRequest,
  ): Promise<Result<undefined, RecallRefusal>>;
  eraseTransfer(
    id: string,
    reason: string,
  ): Promise<Result<undefined, EraseRefusal>>;
  eraseFileRequestTitle(
    id: string,
    reason: string,
  ): Promise<Result<undefined, EraseRefusal>>;
  sayOf(
    id: string,
    request: MistakeRequest,
  ): Promise<Result<undefined, MistakeRefusal>>;
  /**
   * Keeps the Download before resolving to a 60-second link that saves the
   * file. Never log, keep or show the link. Throws when the Download can't be
   * kept.
   */
  download(
    request: DownloadRequest,
    from: RequestedFrom,
  ): Promise<Result<string, DownloadRefusal>>;
  listMisdeliveries(
    page?: number,
  ): Promise<Result<MisdeliveryPage, "notPermitted">>;
  readMisdelivery(
    id: string,
  ): Promise<Result<Misdelivery | undefined, "notPermitted">>;
  isAdministrator(): Promise<boolean>;
  findPeople(email: string): Promise<Result<Author[], "notPermitted">>;
  personDownloads(
    request: PersonDownloadsRequest,
  ): Promise<Result<PersonDownloads | undefined, "notPermitted">>;
}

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
