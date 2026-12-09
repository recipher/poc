import { getUser } from "@poc/auth/react-router.server";
import type { RouterContextProvider } from "react-router";

import type { DailyLimit } from "../index.ts";
import { dailyLimitOf, defaultLimits, type Limits } from "./limits.ts";
import type { ConversationStore } from "./store.ts";

export interface DailyLimitOptions {
  store: ConversationStore;
  /** The server's clock. */
  now?: () => Date;
  limits?: Partial<Limits>;
}

type LoaderArgs = {
  request: Request;
  context: Readonly<RouterContextProvider>;
};

/**
 * `GET /assistant/daily-limit`'s loader: how much of the Session's User's
 * Daily limit is used, as a percentage, and when it resets (`DailyLimit`).
 * The Impersonated User's during an Impersonation, as their use counts
 * against it.
 */
export function dailyLimitLoader({
  store,
  now = () => new Date(),
  limits,
}: DailyLimitOptions) {
  const { dailyLimit } = { ...defaultLimits, ...limits };
  return async ({ context }: LoaderArgs): Promise<Response> => {
    const summary: DailyLimit = await dailyLimitOf({
      store,
      userSub: getUser(context).id,
      now: now(),
      limit: dailyLimit,
    });
    return Response.json(summary, {
      headers: { "Cache-Control": "no-store" },
    });
  };
}
