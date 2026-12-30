import { getUser } from "@poc/auth/react-router.server";
import type { ManagerSummary } from "@poc/tools/time-home";
import type { RouterContextProvider } from "react-router";

import { homeDataContext } from "../data/home.server";
import { timeOffDataContext } from "../data/time-off.server";
import { timeDataContext } from "../data/workers.server";
import { fgaContext } from "../lib/fga.server";
import { waitingAmong, waitsForUser } from "../lib/waiting-requests";
import { teamSummaryOf } from "./team-summary.server";

/**
 * The User's own Worker is among who's off alone, and only the requests they
 * could decide now are counted, as Team's "Waiting for you". Throws `FgaUnavailable`
 * when FGA doesn't answer.
 */
export async function managerSummaryOf(
  context: Readonly<RouterContextProvider>,
  account: string | null,
): Promise<ManagerSummary | undefined> {
  const asker = context.get(fgaContext);
  const timeData = context.get(timeDataContext);
  const homeData = context.get(homeDataContext);
  const accounts = await timeData.managedAccounts(asker);
  if (accounts.length === 0) return undefined;
  const chosen = accounts.find(({ id }) => id === account);
  // Whom they manage as FGA says it, the Copy's Accounts lagging.
  const user = getUser(context);
  const sections = await timeData.sections(asker, user.email);
  const { managed, owned } = sections;
  const [workers, { requests }] = await Promise.all([
    homeData.workersOn(chosen ? [chosen] : accounts, managed),
    waitingAmong(
      { asker, user, time: timeData, timeOff: context.get(timeOffDataContext) },
      sections,
    ),
  ]);
  const others = workers
    .map(({ id }) => id)
    .filter((id) => !owned.includes(id));
  return {
    account: chosen?.id ?? null,
    ...(await teamSummaryOf(context, workers, {
      attended: others,
      waiting: requests.filter(waitsForUser),
    })),
  };
}
