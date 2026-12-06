/**
 * `@poc/nudge`'s React Router adapter, in the browser: the client core
 * wired to `useRevalidator`.
 */
import { useEffect } from "react";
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

/**
 * Revalidates the page's loaders when its App nudges about a kind of record
 * it shows: `useNudges({ kinds: ["account"] })`. A detail page names its
 * record too, `useNudges({ kinds: ["account"], id })`, and passes by Nudges
 * for others. The page connects on its first `useNudges`, once, however
 * many it has. The connection's status is on `<html data-nudges>`, which
 * e2e waits on.
 */
export function useNudges({
  kinds,
  id,
}: {
  kinds: readonly NudgeKind[];
  id?: string;
}) {
  const revalidator = useRevalidator();

  useEffect(() => {
    revalidate = revalidator.revalidate;
  }, [revalidator.revalidate]);

  const key = [...kinds].sort().join(",");
  useEffect(() => {
    client ??= createNudgeClient({
      fetchGrant: () => fetchGrant(),
      connect: mqttConnect,
      revalidate: () => revalidate?.(),
      onStatus: (status) => {
        document.documentElement.dataset.nudges = status;
      },
    });
    return client.listen({ kinds: key.split(",") as NudgeKind[], id });
  }, [key, id]);
}
