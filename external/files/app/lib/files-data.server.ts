import { askFga } from "@poc/fga/react-router.server";
import type { RouterContextProvider } from "react-router";

import { type FilesData, filesDataContext } from "../data/files.server";

/**
 * `ask`'s answer, asked of the request's Files data, for a loader or action.
 * Files' data asks FGA who may see and send what, so when FGA doesn't answer
 * this throws a 503 for the error boundary, never a "no".
 */
export function askFiles<T>(
  context: Readonly<RouterContextProvider>,
  ask: (files: FilesData) => Promise<T>,
): Promise<T> {
  return askFga(context, () => ask(context.get(filesDataContext)));
}
