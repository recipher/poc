// Nudges (ADR 0016): the stage's one `Realtime` (AWS IoT Core over
// WebSockets), which open pages subscribe to, each on its App's topic,
// `poc/<stage>/<app>`, and the forwarder that nudges owning Apps' pages, and
// Time's (ADR 0068), off the Bus. The authoriser and forwarder are `dev: false`: they run in AWS even
// under `sst dev`, so changing them means redeploying the personal stage.

import {
  accountSource,
  filesSource,
  timeSource,
  trackSource,
  workerSource,
} from "@poc/events";

import { bus } from "./bus";
import { maintenanceServer } from "./maintenance";

/**
 * `Nudges`: the stage's topic prefix, which each App's topic sits under.
 * IoT has one endpoint per account and Region, shared by every stage, so
 * the prefix keeps stages apart.
 */
const nudges = new sst.Linkable("Nudges", {
  properties: { topicPrefix: `${$app.name}/${$app.stage}` },
});

/**
 * `NudgesSecret`: what App servers sign tokens with and the authoriser
 * checks them with, generated per stage and never committed. Linked to
 * those alone: publishers need only the prefix.
 */
const nudgesSecret = new sst.Linkable("NudgesSecret", {
  properties: {
    secret: new random.RandomPassword("NudgesSecret", {
      length: 64,
      special: false,
    }).result,
  },
});

/**
 * `Realtime`: linked to an App's server, for the endpoint and authoriser it
 * hands the browser; linked to a publisher, it grants `iot:Publish`.
 */
const realtime = new sst.aws.Realtime("Realtime", {
  authorizer: {
    handler: "packages/nudge/handlers/authorizer.handler",
    link: [nudges, nudgesSecret],
    dev: false,
  },
});

/** What links to Nudges, by what it does with them. */
export const nudgeLinks = {
  /**
   * An App's server, which hands its pages tokens: the endpoint, the
   * authoriser's name and the App's topic for the browser, and the secret
   * to sign with.
   */
  server: [realtime, nudges, nudgesSecret],
  /** Whatever publishes Nudges: `iot:Publish`, the endpoint and the prefix. */
  publisher: [realtime, nudges],
};

/**
 * The server-side Nudge links' properties, for the platform to publish to
 * SSM (`infra/platform.ts`), so an External App whose pages hear Nudges
 * rebuilds them with `platformLinks({ nudges: true })` (ADR 0068): as
 * plain links, without `Realtime`'s `iot:Publish`.
 */
export const nudgeServerLinkProperties = {
  Realtime: { endpoint: realtime.endpoint, authorizer: realtime.authorizer },
  Nudges: { topicPrefix: $output(nudges.properties.topicPrefix) },
  NudgesSecret: nudgesSecret.properties,
};

/**
 * `NudgeForwarder`: publishes each Worker and Account Event as a Nudge on
 * its owning App's topic, each of Time's Time off Events as a Nudge
 * about its Worker on Time's, and each of Track's Events as a Nudge about
 * its Pay run on Track's, and each of Files' but its reminders as one about
 * its Transfer or File request on Files' (ADR 0068). A failed publish is logged and dropped, never retried.
 * Outside the VPC: it needs no database. While the whole suite is under
 * Maintenance (ADR 0048), it drops every Event, reading the switch.
 */
bus.subscribe(
  "NudgeForwarder",
  {
    handler: "packages/nudge/handlers/forwarder.handler",
    link: nudgeLinks.publisher,
    dev: false,
    timeout: "10 seconds",
    retries: 0,
    permissions: maintenanceServer.permissions,
    environment: { ...maintenanceServer.environment },
  },
  {
    pattern: {
      source: [
        accountSource,
        workerSource,
        timeSource,
        trackSource,
        filesSource,
      ],
    },
  },
);
