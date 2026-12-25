// A stand-in for Entities, an External App the suite doesn't run: nothing
// but its `GET /home`, which Home's server reads for an Administrator (ADR
// 0107). Its credential's check and its gate are the real ones; only the
// count is made up. Loaded through Vite (`stand-ins.ts`).

import { withUser } from "@poc/auth/react-router.server";
import { platform } from "@poc/fga";
import { fgaContext } from "@poc/fga/react-router.server";
import { homeEndpoint } from "@poc/tools/react-router.server";
import type { MiddlewareFunction } from "react-router";

import type { DraftSchedules } from "../../home/app/lib/attention.ts";
import { entitiesUrl } from "./config.ts";
import { answering, fga, notFound, standInAuth } from "./stand-in.ts";

const auth = standInAuth("entities", entitiesUrl);

/** What it says of every Draft Schedule, whoever asks. */
const draftSchedules: DraftSchedules = { drafts: 4, outOfDate: 1 };

const home = homeEndpoint({
  slug: "entities",
  checkHomeCredential: auth.checkHomeCredential,
  permitted: (context) =>
    context.get(fgaContext).check(platform, "administrator"),
  read: () => ({ draftSchedules }),
});

/** The stand-in Entities' answer to `request`. */
export const answer = answering([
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
]);
