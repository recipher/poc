import { data, redirect } from "react-router";

import { ScheduledPayRunNotFound } from "../components/pay-run-not-found";
import { readTrack } from "../lib/track-data.server";

import type { Route } from "./+types/scheduled-pay-run";

/**
 * Opens the page of the Pay run that holds the Schedule `scheduleId`, as
 * Entities links a Live Schedule to it, knowing the Schedule's id but not
 * Track's own id for its Pay run, keeping any search. Not found, a 404,
 * when Track holds none, as yet, or the User may not see it.
 */
export async function loader({ params, url, context }: Route.LoaderArgs) {
  const payRunId = await readTrack(context, (track) =>
    track.findScheduledPayRun(params.scheduleId),
  );
  if (!payRunId) throw data(null, { status: 404 });
  return redirect(`/pay-runs/${encodeURIComponent(payRunId)}${url.search}`);
}

/**
 * Never drawn, as the loader redirects or throws, but it makes this a
 * page, not a resource route, so its Not found and the root's refusals
 * show as pages rather than raw JSON.
 */
export default function ScheduledPayRun() {
  return null;
}

/** No Pay run for the Schedule: not found. Anything else goes to the root's. */
export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  return <ScheduledPayRunNotFound error={error} />;
}
