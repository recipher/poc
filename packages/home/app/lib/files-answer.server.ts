// Files' `GET /home` (Files' README, "What Home reads"), and when Home asks
// for it.
import { filesSummary, type FilesSummary } from "@poc/tools/files-home";
import type { RouterContextProvider } from "react-router";

import type { AppAnswer } from "./app-answer.ts";
import { askApp } from "./ask-app.server.ts";
import { filesNeeds, type FilesNeeds } from "./files-needs.ts";
import type { HomeOf } from "./home-of.server.ts";

/** Files' answer, with what Home asked it for: nothing, and it's `absent`. */
export type FilesAnswer = AppAnswer<FilesSummary> & { asked: FilesNeeds };

/**
 * How much waits in Files for the request's User, whose `home` it is: never
 * asked for someone FGA doesn't say may use Files.
 */
export async function askFiles(
  context: Readonly<RouterContextProvider>,
  home: HomeOf,
): Promise<FilesAnswer> {
  const asked: FilesNeeds =
    home.view === "administrator"
      ? { account: null }
      : home.view === "sections"
        ? filesNeeds(home)
        : null;
  if (!asked) return { kind: "absent", asked };
  const answer = await askApp(
    context,
    "files",
    (body) => filesSummary.safeParse(body).data,
    { query: { account: asked.account ?? undefined } },
  );
  return { ...answer, asked };
}
