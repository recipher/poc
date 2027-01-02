import { userContext } from "@poc/auth/react-router.server";
import { fgaContext } from "@poc/fga/react-router.server";
import { fakeAsker } from "@poc/fga/testing";
import { withServer } from "@poc/ui/react-router.testing";
import { render, screen } from "@testing-library/react";
import type { Kysely } from "kysely";
import { createRoutesStub, RouterContextProvider } from "react-router";

import type { DB } from "../../db/types.ts";
import { filesDataContext } from "../data/files.server";
import Counterparty, {
  ErrorBoundary as CounterpartyError,
  loader as counterpartyLoader,
  meta as counterpartyMeta,
} from "../routes/counterparty";
import Everything, {
  action as everythingAction,
  loader as everythingLoader,
  meta as everythingMeta,
} from "../routes/everything";
import EditFileRequest, {
  action as editFileRequestAction,
  clientAction as editFileRequestClientAction,
  ErrorBoundary as EditFileRequestError,
  loader as editFileRequestLoader,
  meta as editFileRequestMeta,
  shouldRevalidate as editFileRequestShouldRevalidate,
} from "../routes/edit-file-request";
import FileRequest, {
  ErrorBoundary as FileRequestError,
  action as fileRequestAction,
  clientAction as fileRequestClientAction,
  loader as fileRequestLoader,
  meta as fileRequestMeta,
} from "../routes/file-request";
import {
  action as eraseFileRequestAction,
  clientAction as eraseFileRequestClientAction,
} from "../routes/file-request-erase";
import Misdeliveries, {
  loader as misdeliveriesLoader,
  meta as misdeliveriesMeta,
} from "../routes/misdeliveries";
import NewFileRequest, {
  action as newFileRequestAction,
  clientAction as newFileRequestClientAction,
  loader as newFileRequestLoader,
  meta as newFileRequestMeta,
} from "../routes/new-file-request";
import NewTransfer, {
  action as newTransferAction,
  clientAction as newTransferClientAction,
  loader as newTransferLoader,
  meta as newTransferMeta,
} from "../routes/new-transfer";
import PersonDownloads, {
  action as personDownloadsAction,
  loader as personDownloadsLoader,
  meta as personDownloadsMeta,
} from "../routes/person-downloads";
import Sections, { loader as sectionsLoader } from "../routes/sections";
import SendToUs, {
  action as sendToUsAction,
  clientAction as sendToUsClientAction,
  loader as sendToUsLoader,
  meta as sendToUsMeta,
} from "../routes/send-to-us";
import ToDo, { loader as toDoLoader, meta as toDoMeta } from "../routes/to-do";
import Transfer, {
  ErrorBoundary as TransferError,
  action as transferAction,
  clientAction as transferClientAction,
  loader as transferLoader,
  meta as transferMeta,
} from "../routes/transfer";
import {
  action as eraseTransferAction,
  clientAction as eraseTransferClientAction,
} from "../routes/transfer-erase";
import {
  action as mistakeAction,
  clientAction as mistakeClientAction,
} from "../routes/transfer-mistake";
import {
  action as recallAction,
  clientAction as recallClientAction,
} from "../routes/transfer-recall";
import YourFiles, {
  loader as yourFilesLoader,
  meta as yourFilesMeta,
} from "../routes/your-files";
import {
  type FilesDataOptions,
  filesDataOf,
  memberGrants,
  testUser,
} from "./data";
import type { TestStorage } from "./storage";
import { TestRoot, TestRootError } from "./test-root";

export interface RenderOptions extends Omit<FilesDataOptions, "asker"> {
  db: Kysely<DB>;
  storage: TestStorage;
  shellOrigin?: string;
}

export function contextOf({
  db,
  storage,
  user = testUser,
  grants = memberGrants("UK Payroll Team"),
  unavailable = false,
  openers,
  erasure,
}: RenderOptions) {
  const context = new RouterContextProvider();
  const asker = fakeAsker(grants, { unavailable });
  context.set(userContext, user);
  context.set(fgaContext, asker);
  context.set(
    filesDataContext,
    filesDataOf(db, storage, { user, asker, unavailable, openers, erasure }),
  );
  return context;
}

export function renderAt(
  url: string,
  { shellOrigin, ...options }: RenderOptions,
) {
  const Stub = createRoutesStub(
    [
      {
        HydrateFallback: () => null,
        id: "root",
        ...(shellOrigin && { loader: () => ({ shellOrigin }) }),
        Component: TestRoot,
        ErrorBoundary: TestRootError,
        children: [
          {
            Component: Sections,
            loader: sectionsLoader,
            children: [
              {
                index: true,
                Component: ToDo,
                loader: toDoLoader,
                meta: toDoMeta,
              },
              {
                path: "everything",
                Component: Everything,
                loader: everythingLoader,
                action: everythingAction,
                meta: everythingMeta,
              },
              {
                path: "counterparties/:type/:counterpartyId",
                Component: Counterparty,
                ErrorBoundary: CounterpartyError,
                loader: counterpartyLoader,
                meta: counterpartyMeta,
              },
              {
                path: "transfers/new",
                Component: NewTransfer,
                loader: newTransferLoader,
                action: withServer(newTransferClientAction, newTransferAction),
                meta: newTransferMeta,
              },
              {
                path: "requests/new",
                Component: NewFileRequest,
                loader: newFileRequestLoader,
                action: withServer(
                  newFileRequestClientAction,
                  newFileRequestAction,
                ),
                meta: newFileRequestMeta,
              },
              {
                path: "requests/:fileRequestId",
                Component: FileRequest,
                ErrorBoundary: FileRequestError,
                loader: fileRequestLoader,
                action: withServer(fileRequestClientAction, fileRequestAction),
                meta: fileRequestMeta,
              },
              {
                path: "requests/:fileRequestId/edit",
                Component: EditFileRequest,
                ErrorBoundary: EditFileRequestError,
                loader: editFileRequestLoader,
                action: withServer(
                  editFileRequestClientAction,
                  editFileRequestAction,
                ),
                shouldRevalidate: editFileRequestShouldRevalidate,
                meta: editFileRequestMeta,
              },
              {
                path: "your-files",
                Component: YourFiles,
                loader: yourFilesLoader,
                meta: yourFilesMeta,
              },
              {
                path: "your-files/send",
                Component: SendToUs,
                loader: sendToUsLoader,
                action: withServer(sendToUsClientAction, sendToUsAction),
                meta: sendToUsMeta,
              },
              {
                path: "transfers/:transferId",
                Component: Transfer,
                ErrorBoundary: TransferError,
                loader: transferLoader,
                action: withServer(transferClientAction, transferAction),
                meta: transferMeta,
              },
              {
                path: "transfers/:transferId/recall",
                action: withServer(recallClientAction, recallAction),
              },
              {
                path: "transfers/:transferId/mistake",
                action: withServer(mistakeClientAction, mistakeAction),
              },
              {
                path: "transfers/:transferId/erase",
                action: withServer(
                  eraseTransferClientAction,
                  eraseTransferAction,
                ),
              },
              {
                path: "requests/:fileRequestId/erase",
                action: withServer(
                  eraseFileRequestClientAction,
                  eraseFileRequestAction,
                ),
              },
              {
                path: "misdeliveries",
                Component: Misdeliveries,
                loader: misdeliveriesLoader,
                meta: misdeliveriesMeta,
              },
              {
                path: "downloads",
                Component: PersonDownloads,
                loader: personDownloadsLoader,
                action: personDownloadsAction,
                meta: personDownloadsMeta,
              },
            ],
          },
        ],
      },
    ] as Parameters<typeof createRoutesStub>[0],
    contextOf(options),
  );
  render(<Stub initialEntries={[url]} />);
}

export const location = () => screen.getByTestId("location").textContent;
