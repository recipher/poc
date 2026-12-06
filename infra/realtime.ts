// Nudges (ADR 0016): the stage's one `Realtime` (AWS IoT Core over
// WebSockets), which open pages subscribe to, each on its App's topic,
// `poc/<stage>/<app>`, and the forwarder that nudges owners' pages off the
// Bus. The authoriser and forwarder are `dev: false`: they run in AWS even
// under `sst dev`, so changing them means redeploying the personal stage.

import { accountSource, workerSource } from "@poc/events";

import { bus } from "./bus";

const secret = new random.RandomPassword("NudgesSecret", {
  length: 64,
  special: false,
});

/**
 * `Nudges`: the secret App servers sign tokens with and the authoriser
 * checks them with, generated per stage and never committed, and the
 * stage's topic prefix. IoT has one endpoint per account and Region, shared
 * by every stage, so the prefix keeps stages apart.
 */
export const nudges = new sst.Linkable("Nudges", {
  properties: {
    secret: secret.result,
    topicPrefix: `${$app.name}/${$app.stage}`,
  },
});

/**
 * `Realtime`: linked to an App's server, for the endpoint and authoriser it
 * hands the browser; linked to a publisher, it grants `iot:Publish`.
 */
export const realtime = new sst.aws.Realtime("Realtime", {
  authorizer: {
    handler: "packages/nudge/handlers/authorizer.handler",
    link: [nudges],
    dev: false,
  },
});

/**
 * `NudgeForwarder`: publishes each Worker and Account Event as a Nudge on
 * its owner's topic. A failed publish is logged and dropped, never retried.
 * Outside the VPC: it needs no database.
 */
bus.subscribe(
  "NudgeForwarder",
  {
    handler: "packages/nudge/handlers/forwarder.handler",
    link: [realtime, nudges],
    dev: false,
    timeout: "10 seconds",
    retries: 0,
  },
  { pattern: { source: [accountSource, workerSource] } },
);
