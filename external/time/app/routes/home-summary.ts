import { home } from "../home/home.server";
import { managerSummaryOf } from "../home/manager-summary.server";
import { workerSummaryOf } from "../home/worker-summary.server";

import type { Route } from "./+types/home-summary";

/**
 * `GET /home`: what Home shows its User of Time (ADR 0107), each part there
 * only for a User who has it: `worker`, of their own Worker, and `manager`, of the
 * Workers they manage, those of the Account `?account=<id>` alone if it's one
 * of theirs. The root's
 * middleware refuses anyone but Home's server, a signed-in browser included.
 */
export function loader({ request, context }: Route.LoaderArgs) {
  return home.answer(context, async () => {
    // Each part a User may have, read at once: a part of its own per hat.
    const account = new URL(request.url).searchParams.get("account");
    const [worker, manager] = await Promise.all([
      workerSummaryOf(context),
      managerSummaryOf(context, account),
    ]);
    return { ...(worker && { worker }), ...(manager && { manager }) };
  });
}
