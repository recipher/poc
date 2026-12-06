import { Resource } from "sst";

/** What the stage's `Realtime` link gives: IoT's endpoint and authoriser. */
export interface RealtimeLink {
  /** The account's IoT data endpoint host, with no scheme. */
  endpoint: string;
  /** The IoT custom authoriser's name, for browsers to connect through. */
  authorizer: string;
}

/** What the stage's `Nudges` link gives: the token secret and topic prefix. */
export interface NudgesLink {
  /** Signs and verifies tokens. Generated per stage, never committed. */
  secret: string;
  /** `poc/<stage>`, which each App's topic sits under. */
  topicPrefix: string;
}

/** Both links, as a server that issues tokens or publishes reads them. */
export interface NudgeLinks {
  realtime: RealtimeLink;
  nudges: NudgesLink;
}

/**
 * The `Realtime` and `Nudges` links, or `undefined` without both, as in
 * unit tests and Isolation via a stage that lacks them. Reading a missing
 * link from `Resource` throws, so each is checked first.
 */
export function nudgeLinks(): NudgeLinks | undefined {
  if (!("Realtime" in Resource) || !("Nudges" in Resource)) return undefined;
  // Typed here, not by the generated `sst-env.d.ts`, which a package
  // importing this one may not include.
  return {
    realtime: Resource.Realtime as RealtimeLink,
    nudges: Resource.Nudges as NudgesLink,
  };
}
