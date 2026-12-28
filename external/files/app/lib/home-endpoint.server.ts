import { homeEndpoint } from "@poc/tools/react-router.server";

import { filesDataContext } from "../data/files.server";
import { auth } from "./auth.server";
import { slug } from "./slug";

/**
 * Files' `GET /home`: how much waits for its User here (ADR 0108), for Home's
 * own credential (ADR 0107), `?account=<id>` narrowing the Accounts' to one.
 * Nobody is refused: what's counted is asked of FGA as it's read, so a User
 * on neither side gets an empty answer.
 */
export const home = homeEndpoint({
  slug,
  checkHomeCredential: auth.checkHomeCredential,
  read: ({ request, context }) =>
    context
      .get(filesDataContext)
      .countForHome(new URL(request.url).searchParams.get("account")),
});
