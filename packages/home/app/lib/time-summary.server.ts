// Time's `GET /home` (Time's README, "What Home shows"), and when Home asks
// for it.
import {
  type ManagerSummary,
  timeSummary,
  type TimeSummary,
} from "@poc/tools/time-home";
import type { RouterContextProvider } from "react-router";

import type { AppAnswer } from "./app-answer.ts";
import { askApp } from "./ask-app.server.ts";
import type { HomeOf } from "./home-of.server.ts";
import { timeNeeds, type TimeNeeds } from "./time-needs.ts";

/** Time's answer, with what Home asked it for: nothing, and it's `absent`. */
export type TimeAnswer = AppAnswer<TimeSummary> & { asked: TimeNeeds };

/**
 * What Time shows the request's User, for what their `home` needs of it:
 * never asked for an Administrator.
 */
export async function askTime(
  context: Readonly<RouterContextProvider>,
  home: HomeOf,
): Promise<TimeAnswer> {
  const asked: TimeNeeds =
    home.view === "sections"
      ? timeNeeds(home.sections)
      : { worker: null, managed: null };
  if (!asked.worker && !asked.managed) return { kind: "absent", asked };

  const account = asked.managed?.account ?? null;
  const answer = await askApp(
    context,
    "time",
    (body) => {
      const { success, data } = timeSummary.safeParse(body);
      if (!success) return undefined;
      const { worker, manager } = data;
      return {
        worker,
        manager: manager && isOf(manager, account) ? manager : undefined,
      };
    },
    { query: { account: account ?? undefined } },
  );
  return { ...answer, asked };
}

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
