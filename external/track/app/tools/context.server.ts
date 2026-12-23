import type { Asker } from "@poc/fga";
import type { RouterContextProvider } from "react-router";

import { type TrackData, trackDataContext } from "../data/track.server.ts";
import { fgaContext } from "../lib/fga.server.ts";

/**
 * What Track hands its Tools: its data, read as the request's User, and
 * their asker, the same two a loader takes from the request's context.
 */
export interface TrackToolContext {
  track: TrackData;
  asker: Asker;
}

/** A request's {@link TrackToolContext}, as the root's middleware left it. */
export function trackToolContext(
  context: Readonly<RouterContextProvider>,
): TrackToolContext {
  return {
    track: context.get(trackDataContext),
    asker: context.get(fgaContext),
  };
}
