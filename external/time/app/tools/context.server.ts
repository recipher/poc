import { getUser, type User } from "@poc/auth/react-router.server";
import type { Asker } from "@poc/fga";
import type { RouterContextProvider } from "react-router";

import { policiesDataContext } from "../data/policies.server.ts";
import type { PoliciesData } from "../data/policies-data.ts";
import {
  type TimeOffData,
  timeOffDataContext,
} from "../data/time-off.server.ts";
import { type TimeData, timeDataContext } from "../data/workers.server.ts";
import { fgaContext } from "../lib/fga.server.ts";
import { todayContext } from "../lib/today.server.ts";

/**
 * What Time hands its Tools: the request's User, their asker, today, and
 * Time's data read as them, the same a loader takes from the request's
 * context.
 */
export interface TimeToolContext {
  user: User;
  asker: Asker;
  today: string;
  time: TimeData;
  timeOff: TimeOffData;
  policies: PoliciesData;
}

/** A request's {@link TimeToolContext}, as the root's middleware left it. */
export function timeToolContext(
  context: Readonly<RouterContextProvider>,
): TimeToolContext {
  return {
    user: getUser(context),
    asker: context.get(fgaContext),
    today: context.get(todayContext),
    time: context.get(timeDataContext),
    timeOff: context.get(timeOffDataContext),
    policies: context.get(policiesDataContext),
  };
}
