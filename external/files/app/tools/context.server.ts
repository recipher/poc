import type { RouterContextProvider } from "react-router";

import { type FilesData, filesDataContext } from "../data/files.server.ts";

export interface FilesToolContext {
  files: Pick<FilesData, "findTransfers" | "findFileRequests">;
}

export const filesToolContext = (
  context: Readonly<RouterContextProvider>,
): FilesToolContext => ({ files: context.get(filesDataContext) });
