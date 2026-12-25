/**
 * `@poc/nudge`'s React Router adapter, in the browser: the client core
 * wired to `useRevalidator`.
 */
import { useEffect, useState, useSyncExternalStore } from "react";
import { useRevalidator } from "react-router";

import {
  createNudgeClient,
  fetchGrant,
  mqttConnect,
  type NudgeClient,
} from "./client.ts";
import type { NudgeKind } from "./index.ts";

/** The page's one client, shared by every `useNudges` on it. */
let client: NudgeClient | undefined;
/** The latest mounted `revalidate`, which revalidates every active loader. */
let revalidate: (() => Promise<void>) | undefined;
/** Whether a revalidation for a Nudge is being started right now. */
let forNudge = false;

/**
 * Whether the revalidation now starting is for a Nudge, for a route's
 * `shouldRevalidate`: a loader that reads nothing the App copies can sit it
 * out. False for any other, a reconnect's included. React Router asks
 * `shouldRevalidate` before `revalidate()` returns; if it ever asked later,
 * this would say false and the loader would run, which is safe.
 */
export const revalidatingForNudge = () => forNudge;

/**
 * Revalidates the page's loaders when its App nudges about a kind of record
 * it shows: `useNudges({ kinds: ["account"] })`. A detail page names its
 * record too, `useNudges({ kinds: ["account"], id })`, and passes by Nudges
 * for others. The page connects on its first `useNudges`, once, however
 * many it has, and disconnects once none is mounted. The connection's
 * status is on `<html data-nudges>`, which e2e waits on.
 */
export function useNudges({
  kinds,
  id,
}: {
  kinds: readonly NudgeKind[];
  id?: string;
}) {
  const revalidator = useRevalidator();
  const renderedAt = useRenderedAt();

  useEffect(() => {
    revalidate = revalidator.revalidate;
  }, [revalidator.revalidate]);

  const key = [...kinds].sort().join(",");
  useEffect(() => {
    client ??= createNudgeClient({
      fetchGrant,
      connect: mqttConnect,
      revalidate: (cause) => {
        forNudge = cause === "nudge";
        try {
          return revalidate?.();
        } finally {
          forNudge = false;
        }
      },
      onStatus: (status) => {
        document.documentElement.dataset.nudges = status;
      },
    });
    return client.listen({
      kinds: key.split(",") as NudgeKind[],
      id,
      renderedAt,
    });
  }, [key, id, renderedAt]);
}

/**
 * When the page's data was rendered. A page hydrating server-rendered HTML
 * got its data at the navigation's start, when its loaders ran on the
 * server. One that a client-side navigation rendered got it just before
 * its first render. Only hydration renders with the server's snapshot.
 */
function useRenderedAt(): number {
  const hydrating = useSyncExternalStore(
    noSubscription,
    () => false,
    () => true,
  );
  const [renderedAt] = useState(() =>
    hydrating ? performance.timeOrigin : Date.now(),
  );
  return renderedAt;
}

function noSubscription() {
  return () => {};
}
