// A stand-in for Files, an External App the suite doesn't run: nothing but
// its `GET /home`, which Home's server reads (ADR 0107). Its credential's
// check and FGA are the real ones; only the counts are made up. Loaded
// through Vite (`stand-ins.ts`).

import { getUser, withUser } from "@poc/auth/react-router.server";
import { platform } from "@poc/fga";
import { fgaContext } from "@poc/fga/react-router.server";
import type { FilesSummary } from "@poc/tools/files-home";
import { homeEndpoint } from "@poc/tools/react-router.server";
import type { MiddlewareFunction } from "react-router";

import { filesTestUrl, filesUrl } from "./config.ts";
import {
  answering,
  fga,
  homeFailures,
  notFound,
  standInAuth,
} from "./stand-in.ts";

const auth = standInAuth("files", filesUrl);
const failures = homeFailures(filesTestUrl);

/** What it says of a Payroll provider member's files, and of our staff's. */
const counterparty: FilesSummary["counterparty"] = {
  filesToDownload: 2,
  fileRequests: { count: 1, overdue: 1 },
  copiesToDelete: 1,
};
const staff: FilesSummary["staff"] = {
  possibleMistakes: 1,
  toDo: 2,
  copiesToDelete: 0,
};

const home = homeEndpoint({
  slug: "files",
  checkHomeCredential: auth.checkHomeCredential,
  read: async ({ context }): Promise<FilesSummary> => {
    failures.check(getUser(context).email);
    const [member, administrator] = await context.get(fgaContext).checkEach([
      { object: "app:files", relation: "payroll_provider_member" },
      { object: platform, relation: "administrator" },
    ]);
    return { ...(member && { counterparty }), ...(administrator && { staff }) };
  },
});

/** The stand-in Files' answer to `request`, or to a test's own. */
export const answer = failures.setBefore(
  answering([
    {
      id: "root",
      path: "/",
      middleware: [
        home.signIn(notFound),
        withUser((user, context) =>
          context.set(fgaContext, fga.asker(user.email)),
        ),
      ] as MiddlewareFunction[],
      children: [{ id: "home", path: "home", loader: home.loader }],
    },
  ]),
);
