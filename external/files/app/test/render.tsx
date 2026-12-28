import { userContext } from "@poc/auth/react-router.server";
import { fgaContext } from "@poc/fga/react-router.server";
import { fakeAsker } from "@poc/fga/testing";
import { render, screen } from "@testing-library/react";
import type { Kysely } from "kysely";
import { createRoutesStub, RouterContextProvider } from "react-router";

import type { DB } from "../../db/types.ts";
import { filesDataContext } from "../data/files.server";
import Counterparty, {
  loader as counterpartyLoader,
  meta as counterpartyMeta,
} from "../routes/counterparty";
import Everything, {
  action as everythingAction,
  loader as everythingLoader,
  meta as everythingMeta,
} from "../routes/everything";
import FileRequest, {
  action as fileRequestAction,
  loader as fileRequestLoader,
  meta as fileRequestMeta,
} from "../routes/file-request";
import { action as eraseFileRequestAction } from "../routes/file-request-erase";
import Misdeliveries, {
  loader as misdeliveriesLoader,
  meta as misdeliveriesMeta,
} from "../routes/misdeliveries";
import NewFileRequest, {
  action as newFileRequestAction,
  loader as newFileRequestLoader,
  meta as newFileRequestMeta,
} from "../routes/new-file-request";
import NewTransfer, {
  action as newTransferAction,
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
  loader as sendToUsLoader,
  meta as sendToUsMeta,
} from "../routes/send-to-us";
import ToDo, { loader as toDoLoader, meta as toDoMeta } from "../routes/to-do";
import Transfer, {
  action as transferAction,
  loader as transferLoader,
  meta as transferMeta,
} from "../routes/transfer";
import { action as eraseTransferAction } from "../routes/transfer-erase";
import { action as mistakeAction } from "../routes/transfer-mistake";
import { action as recallAction } from "../routes/transfer-recall";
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
  /** The Shell's, as the root loader gives it: none, as in Isolation. */
  shellOrigin?: string;
}

/**
 * The router context Files' root middleware leaves a request, for the User
 * `options` describe: for calling a loader or action directly.
 */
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

/**
 * Renders Files' pages at `url`, as `app/routes.ts` lays them out, for the
 * User `options` describe.
 */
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
                loader: counterpartyLoader,
                meta: counterpartyMeta,
              },
              {
                path: "transfers/new",
                Component: NewTransfer,
                loader: newTransferLoader,
                action: newTransferAction,
                meta: newTransferMeta,
              },
              {
                path: "requests/new",
                Component: NewFileRequest,
                loader: newFileRequestLoader,
                action: newFileRequestAction,
                meta: newFileRequestMeta,
              },
              {
                path: "requests/:fileRequestId",
                Component: FileRequest,
                loader: fileRequestLoader,
                action: fileRequestAction,
                meta: fileRequestMeta,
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
                action: sendToUsAction,
                meta: sendToUsMeta,
              },
              {
                path: "transfers/:transferId",
                Component: Transfer,
                loader: transferLoader,
                action: transferAction,
                meta: transferMeta,
              },
              {
                path: "transfers/:transferId/recall",
                action: recallAction,
              },
              {
                path: "transfers/:transferId/mistake",
                action: mistakeAction,
              },
              {
                path: "transfers/:transferId/erase",
                action: eraseTransferAction,
              },
              {
                path: "requests/:fileRequestId/erase",
                action: eraseFileRequestAction,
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

/** The address the page is at. */
export const location = () => screen.getByTestId("location").textContent;
