import type { RouterContextProvider } from "react-router";

import { type FilesData, filesDataContext } from "../data/files.server.ts";

/** What Files hands its Tools: what finds things in its data, as the User. */
export interface FilesToolContext {
  files: Pick<FilesData, "findTransfers" | "findFileRequests">;
}

/** A request's {@link FilesToolContext}, as the root's middleware left it. */
export const filesToolContext = (
  context: Readonly<RouterContextProvider>,
): FilesToolContext => ({ files: context.get(filesDataContext) });
