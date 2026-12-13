import type { Runtime } from "@poc/frame/isolation.server";
import { createContext } from "react-router";

import { isIsoDate } from "./days.ts";

/**
 * Today, as an ISO date: the day it is in UTC, as each day's count is fixed
 * once the date is over in UTC (ADR 0066). On a dev server, `TIME_TODAY`
 * fixes it instead, as the e2e run sets it so its seed and pages agree; it's
 * ignored anywhere else, so a stray variable on a deployed stage, production
 * above all, can't move Time's today. The one place Time reads the clock:
 * every function that depends on today takes it as an argument.
 */
export function todayOf(
  { env, dev }: Runtime = runtime(),
  now: Date = new Date(),
): string {
  const fixed = dev ? env.TIME_TODAY : undefined;
  if (fixed === undefined || fixed === "")
    return now.toISOString().slice(0, 10);
  if (!isIsoDate(fixed)) {
    throw new Error(`TIME_TODAY is ${fixed}, which isn't a YYYY-MM-DD date`);
  }
  return fixed;
}

/**
 * This process's {@link Runtime}, like `@poc/frame`'s `currentRuntime` but
 * safe outside Vite: the subscriber's Lambda and the `tsx` scripts call
 * `todayOf` too, through `receive`, and there `import.meta.env` is
 * undefined, so they're never a dev server and take the clock's day.
 */
function runtime(): Runtime {
  const vite = import.meta.env as ImportMetaEnv | undefined;
  return { env: process.env, dev: vite?.DEV === true };
}

/**
 * Each request's today, which the root middleware sets from `todayOf`
 * once, so a request's loaders all agree on it and tests give their own.
 */
export const todayContext = createContext<string>();
