import type { Asker } from "@poc/fga";
import type { RouterContextProvider } from "react-router";

import { type TrackData, trackDataContext } from "../data/track.server.ts";
import { fgaContext } from "../lib/fga.server.ts";

export interface TrackToolContext {
  track: TrackData;
  asker: Asker;
}

export function trackToolContext(
  context: Readonly<RouterContextProvider>,
): TrackToolContext {
  return {
    track: context.get(trackDataContext),
    asker: context.get(fgaContext),
  };
}
