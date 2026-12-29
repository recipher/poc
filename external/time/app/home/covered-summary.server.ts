import { getUser } from "@poc/auth/react-router.server";
import type { CoveredSummary } from "@poc/tools/time-home";
import type { RouterContextProvider } from "react-router";

import { homeDataContext } from "../data/home.server";
import { timeDataContext } from "../data/workers.server";
import { fgaContext } from "../lib/fga.server";
import { teamSummaryOf } from "./team-summary.server";

/**
 * Who's off among every Worker the User's HR teams cover, and what needs
 * attention of the Unallocated alone, whom Team lists at
 * `account=unallocated`. Throws `FgaUnavailable` when FGA doesn't answer.
 */
export async function coveredSummaryOf(
  context: Readonly<RouterContextProvider>,
): Promise<CoveredSummary | undefined> {
  const asker = context.get(fgaContext);
  const timeData = context.get(timeDataContext);
  const workers = await context
    .get(homeDataContext)
    .workersWith(await timeData.coveredWorkers(asker));
  if (workers.length === 0) return undefined;
  const owned = await timeData.ownedWorkers(asker, getUser(context).email);
  const unallocated = workers
    .filter(({ id, whose }) => whose.account === null && !owned.includes(id))
    .map(({ id }) => id);
  return teamSummaryOf(context, workers, unallocated);
}
