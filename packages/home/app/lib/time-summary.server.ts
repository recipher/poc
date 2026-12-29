// Time's `GET /home` (Time's README, "What Home shows"), and when Home asks
// for it.
import {
  type ManagerSummary,
  timeSummary,
  type TimeSummary,
} from "@poc/tools/time-home";
import type { RouterContextProvider } from "react-router";

import type { Sections } from "../data/sections.server.ts";
import type { AppAnswer } from "./app-answer.ts";
import { askApp } from "./ask-app.server.ts";
import type { HomeOf } from "./home-of.server.ts";
import { timeNeeds, type TimeNeeds } from "./time-needs.ts";

export type TimeAnswer = AppAnswer<TimeSummary> & { asked: TimeNeeds };

export async function askTime(
  context: Readonly<RouterContextProvider>,
  home: HomeOf,
): Promise<TimeAnswer> {
  const asked: TimeNeeds =
    home.view === "sections"
      ? timeNeeds(home.sections, coversAny(home.sections))
      : { worker: null, managed: null, covered: false };
  if (!asked.worker && !asked.managed && !asked.covered) {
    return { kind: "absent", asked };
  }

  const account = asked.managed?.account ?? null;
  const answer = await askApp(
    context,
    "time",
    (body) => {
      const { success, data } = timeSummary.safeParse(body);
      if (!success) return undefined;
      const { worker, manager, covered } = data;
      return {
        worker,
        manager: manager && isOf(manager, account) ? manager : undefined,
        covered,
      };
    },
    {
      query: {
        account: account ?? undefined,
        covered: asked.covered ? "1" : undefined,
      },
    },
  );
  return { ...answer, asked };
}

const coversAny = ({ coveredWorkers }: Sections) =>
  coveredWorkers !== null &&
  coveredWorkers !== "unavailable" &&
  coveredWorkers.length > 0;

/**
 * Whether `manager` is of the Account `asked` for, or of them all for none.
 * Time answers for every Account when it doesn't take that one for the
 * User's, as while its lists lag behind Home's. It says which it answered
 * for, but for a Time a deploy behind, whose rows alone can tell.
 */
const isOf = (
  { account, leaveToDecide, whosOff }: ManagerSummary,
  asked: string | null,
) =>
  account !== undefined
    ? account === asked
    : asked === null ||
      [
        ...leaveToDecide.items,
        ...whosOff.today,
        ...whosOff.upcoming.items,
      ].every((item) => item.account.id === asked);
