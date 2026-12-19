import type { Asker } from "@poc/fga";
import type { RouterContextProvider } from "react-router";

import {
  type HolidaysData,
  holidaysDataContext,
} from "../data/holidays.server.ts";
import { fgaContext } from "../lib/fga.server.ts";

/**
 * What Holidays hands its Tools: its data, read as the request's User, and
 * their asker, the same two a loader takes from the request's context.
 */
export interface HolidaysToolContext {
  holidays: HolidaysData;
  asker: Asker;
}

/** A request's {@link HolidaysToolContext}, as the root's middleware left it. */
export function holidaysToolContext(
  context: Readonly<RouterContextProvider>,
): HolidaysToolContext {
  return {
    holidays: context.get(holidaysDataContext),
    asker: context.get(fgaContext),
  };
}
