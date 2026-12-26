import { homeEndpoint } from "@poc/tools/react-router.server";

import { auth } from "../lib/auth.server";
import { slug } from "../lib/slug";
import { managerSummaryOf } from "./manager-summary.server";
import { workerSummaryOf } from "./worker-summary.server";

/**
 * Time's `GET /home`: what Home shows its User of Time (ADR 0107), each part
 * there only for a User who has it: `worker`, of their own Worker, and
 * `manager`, of the Workers they manage, those of the Account
 * `?account=<id>` alone if it's one of theirs. Nobody is refused: what each
 * part holds is asked of FGA as it's read, so a User with nothing in Time
 * gets an empty answer.
 */
export const home = homeEndpoint({
  slug,
  checkHomeCredential: auth.checkHomeCredential,
  async read({ request, context }) {
    const account = new URL(request.url).searchParams.get("account");
    const [worker, manager] = await Promise.all([
      workerSummaryOf(context),
      managerSummaryOf(context, account),
    ]);
    return { ...(worker && { worker }), ...(manager && { manager }) };
  },
});
