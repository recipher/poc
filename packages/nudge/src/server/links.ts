import { Resource } from "sst";

/** What the stage's `Realtime` link gives: IoT's endpoint and authoriser. */
export interface RealtimeLink {
  /** The account's IoT data endpoint host, with no scheme. */
  endpoint: string;
  /** The IoT custom authoriser's name, for browsers to connect through. */
  authorizer: string;
}

/** What the stage's `Nudges` link gives: the topic prefix. */
export interface NudgesLink {
  /** `poc/<stage>`, which each App's topic sits under. */
  topicPrefix: string;
}

/**
 * What the stage's `NudgesSecret` link gives, to App servers and the
 * authoriser only: what tokens are signed and verified with. Generated per
 * stage, never committed.
 */
export interface NudgesSecretLink {
  secret: string;
}

/** The links a publisher reads: where to publish, and under what prefix. */
export interface NudgePublisherLinks {
  realtime: RealtimeLink;
  nudges: NudgesLink;
}

/** The links an App's server reads to issue tokens: a publisher's, and the secret. */
export interface NudgeLinks extends NudgePublisherLinks {
  nudgesSecret: NudgesSecretLink;
}

// Each link is read only if it's there, as in unit tests and Isolation via
// a stage that lacks them: reading a missing link from `Resource` throws.
// Typed here, not by the generated `sst-env.d.ts`, which a package
// importing this one may not include.

/** The `Realtime` and `Nudges` links, or `undefined` without both. */
export function nudgePublisherLinks(): NudgePublisherLinks | undefined {
  if (!("Realtime" in Resource) || !("Nudges" in Resource)) return undefined;
  return {
    realtime: Resource.Realtime as RealtimeLink,
    nudges: Resource.Nudges as NudgesLink,
  };
}

/** The `Realtime`, `Nudges` and `NudgesSecret` links, or `undefined` without all three. */
export function nudgeLinks(): NudgeLinks | undefined {
  const publisher = nudgePublisherLinks();
  if (!publisher || !("NudgesSecret" in Resource)) return undefined;
  return {
    ...publisher,
    nudgesSecret: Resource.NudgesSecret as NudgesSecretLink,
  };
}
