import { askFga } from "@poc/fga/react-router.server";
import type { RouterContextProvider } from "react-router";

import { type TrackData, trackDataContext } from "../data/track.server";

/**
 * `read`'s answer, read from the request's Track data, for a loader or
 * action. Track's data asks FGA who may see what, so when FGA doesn't
 * answer this throws a 503 for the error boundary, never a "no".
 */
export function readTrack<T>(
  context: Readonly<RouterContextProvider>,
  read: (track: TrackData) => Promise<T>,
): Promise<T> {
  return askFga(context, () => read(context.get(trackDataContext)));
}
