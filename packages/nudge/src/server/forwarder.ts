import { bestEffort, type Nudged, type Nudger } from "./nudger.ts";

/** What EventBridge hands the forwarder: the parts it reads. */
export interface ForwardedEnvelope {
  source: string;
  "detail-type": string;
  detail: unknown;
}

/** Each owner's Events' `source`, the App that owns it, and its record. */
const owners = {
  "poc.account": { app: "account", kind: "account" },
  "poc.worker": { app: "worker", kind: "worker" },
} as const;

/**
 * The Nudge for the owner's pages about the record an Event announces, or
 * `undefined` for an Event from no owner, or one with no record id.
 */
export function forwardedNudge({
  source,
  detail,
}: ForwardedEnvelope): Nudged | undefined {
  if (!Object.hasOwn(owners, source)) return undefined;
  const { app, kind } = owners[source as keyof typeof owners];
  const id = (detail as Record<string, { id?: unknown } | undefined>)?.[kind]
    ?.id;
  if (typeof id !== "string") return undefined;
  return { app, nudge: { kind, id } };
}

/**
 * The forwarder's Lambda handler, on the Bus filtered on the owners'
 * sources: publishes each Event as a Nudge on the owner's topic. An Event
 * goes out only after its write commits, so the owner's pages refetch
 * committed data. A failed publish is logged and swallowed, so EventBridge
 * doesn't retry it.
 */
export function forwarderHandler(nudger: Nudger) {
  const nudges = bestEffort(nudger);
  return async (envelope: ForwardedEnvelope): Promise<void> => {
    const forwarded = forwardedNudge(envelope);
    if (forwarded) await nudges.nudge(forwarded.app, forwarded.nudge);
  };
}
