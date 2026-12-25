import { home } from "../home/home.server";
import { workerSummaryOf } from "../home/worker-summary.server";

import type { Route } from "./+types/home-summary";

/**
 * `GET /home`: what Home shows its User of Time (ADR 0107), each part there
 * only for a User who has it: `worker`, of their own Worker. The root's
 * middleware refuses anyone but Home's server, a signed-in browser included.
 */
export function loader({ context }: Route.LoaderArgs) {
  return home.answer(context, async () => {
    // Each part a User may have, read at once: a part of its own per hat.
    const [worker] = await Promise.all([workerSummaryOf(context)]);
    return { ...(worker && { worker }) };
  });
}
