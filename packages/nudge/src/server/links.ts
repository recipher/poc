import { Resource } from "sst";

export interface RealtimeLink {
  /** The account's IoT data endpoint host, with no scheme. */
  endpoint: string;
  authorizer: string;
}

export interface NudgesLink {
  /** `poc/<stage>`, which each App's topic sits under. */
  topicPrefix: string;
}

/**
 * Generated per stage, never committed; linked to App servers and the
 * authoriser only.
 */
export interface NudgesSecretLink {
  secret: string;
}

export interface NudgePublisherLinks {
  realtime: RealtimeLink;
  nudges: NudgesLink;
}

export interface NudgeLinks extends NudgePublisherLinks {
  nudgesSecret: NudgesSecretLink;
}

// Each link is read only if it's there, as in unit tests and Isolation via
// a stage that lacks them: reading a missing link from `Resource` throws.
// Typed here, not by the generated `sst-env.d.ts`, which a package
// importing this one may not include.

export function nudgePublisherLinks(): NudgePublisherLinks | undefined {
  if (!("Realtime" in Resource) || !("Nudges" in Resource)) return undefined;
  return {
    realtime: Resource.Realtime as RealtimeLink,
    nudges: Resource.Nudges as NudgesLink,
  };
}

export function nudgeLinks(): NudgeLinks | undefined {
  const publisher = nudgePublisherLinks();
  if (!publisher || !("NudgesSecret" in Resource)) return undefined;
  return {
    ...publisher,
    nudgesSecret: Resource.NudgesSecret as NudgesSecretLink,
  };
}
