// The shape of a Nudge (ADR 0016): what an App tells its open pages when a
// Worker, Account, Legal Entity, Pay group, Pay run, Transfer or File request
// changes, so a page showing that kind of record fetches its data again.
// Shapes only, safe to import anywhere; publishing is in
// `@poc/nudge/server`, listening in `@poc/nudge/client`.

import { accountSource, type Event, workerSource } from "@poc/events";
import { z } from "zod";

/** The kinds of record a Nudge can be about. */
export const nudgeKinds = [
  "worker",
  "account",
  "legal-entity",
  "pay-group",
  "pay-run",
  "transfer",
  "file-request",
] as const;

export type NudgeKind = (typeof nudgeKinds)[number];

/**
 * A Nudge: which kind of record changed, and its id. It carries no record
 * data: a page that hears it revalidates its loaders.
 */
export const nudge = z.object({
  kind: z.enum(nudgeKinds),
  id: z.string(),
});

export type Nudge = z.infer<typeof nudge>;

/**
 * The kind of record each owning App's Events are about, by their `source`. The
 * owning App is the App of the same name: Worker's Events are about Workers.
 */
export const kindBySource = {
  [accountSource]: "account",
  [workerSource]: "worker",
} as const satisfies Record<Event["source"], NudgeKind & NudgingApp>;

/**
 * The Apps whose pages hear Nudges, each on its own topic. Time, Track
 * and Files are External Apps: the platform's forwarder nudges their pages from their
 * Events, and they only subscribe (ADR 0068).
 */
export const nudgingApps = [
  "worker",
  "account",
  "home",
  "time",
  "track",
  "files",
] as const;

export type NudgingApp = (typeof nudgingApps)[number];

/** Whether `app` names an App that nudges its pages. */
export function isNudgingApp(app: unknown): app is NudgingApp {
  return nudgingApps.includes(app as NudgingApp);
}

/**
 * What an App's token route gives a page with a live Session: a token, the
 * MQTT-over-WebSocket URL to connect to (naming IoT's authoriser), and the
 * App's topic.
 */
export interface NudgeGrant {
  token: string;
  url: string;
  topic: string;
}

/**
 * An App's topic, `poc/<stage>/<app>`, given the stage's prefix
 * (`poc/<stage>`). IoT has one endpoint per account and Region, shared by
 * every stage, so the prefix is what keeps stages apart.
 */
export function topicFor(prefix: string, app: NudgingApp): string {
  return `${prefix}/${app}`;
}
