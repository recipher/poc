import { getUser } from "@poc/auth/react-router.server";
import type { CoveredSummary } from "@poc/tools/time-home";
import type { RouterContextProvider } from "react-router";

import { homeDataContext } from "../data/home.server";
import { timeOffDataContext } from "../data/time-off.server";
import { timeDataContext } from "../data/workers.server";
import { fgaContext } from "../lib/fga.server";
import { waitingAmong } from "../lib/waiting-requests";
import { teamSummaryOf } from "./team-summary.server";

/**
 * Who's off among every Worker the User's HR teams cover, the requests that
 * are the HR team's alone to decide (`forHrTeam`), which Team lists at
 * `hr=1`, and what else needs attention of the Unallocated alone, whom it
 * lists at `account=unallocated`. Throws `FgaUnavailable` when FGA doesn't answer.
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
  const user = getUser(context);
  const sections = await timeData.sections(asker, user.email);
  const { requests } = await waitingAmong(
    { asker, user, time: timeData, timeOff: context.get(timeOffDataContext) },
    sections,
  );
  const unallocated = workers
    .filter(
      ({ id, whose }) => whose.account === null && !sections.owned.includes(id),
    )
    .map(({ id }) => id);
  return teamSummaryOf(context, workers, {
    attended: unallocated,
    waiting: requests.filter(({ forHrTeam }) => forHrTeam),
  });
}
