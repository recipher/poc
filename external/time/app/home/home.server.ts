import { homeEndpoint } from "@poc/tools/react-router.server";

import { auth } from "../lib/auth.server";
import { slug } from "../lib/slug";
import { coveredSummaryOf } from "./covered-summary.server";
import { managerSummaryOf } from "./manager-summary.server";
import { workerSummaryOf } from "./worker-summary.server";

/**
 * Time's `GET /home`: what Home shows its User of Time (ADR 0107), each part
 * there only for a User who has it: `worker`, of their own Worker, and
 * `manager`, of the Workers they manage, those of the Account
 * `?account=<id>` alone if it's one of theirs, and `covered`, of the Workers
 * their HR teams cover, for a Home that asks with `?covered`. Nobody is refused: what each
 * part holds is asked of FGA as it's read, so a User with nothing in Time
 * gets an empty answer.
 */
export const home = homeEndpoint({
  slug,
  checkHomeCredential: auth.checkHomeCredential,
  async read({ request, context }) {
    const { searchParams } = new URL(request.url);
    const [worker, manager, covered] = await Promise.all([
      workerSummaryOf(context),
      managerSummaryOf(context, searchParams.get("account")),
      searchParams.has("covered") ? coveredSummaryOf(context) : undefined,
    ]);
    return {
      ...(worker && { worker }),
      ...(manager && { manager }),
      ...(covered && { covered }),
    };
  },
});
