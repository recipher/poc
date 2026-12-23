// The stub's stand-ins for the platform's Bus and Realtime, for Track's
// Nudges (ADR 0068), as the platform's e2e stub has them
// (`packages/e2e/stub/nudges.ts`): EventBridge's `PutEvents`, which Track's
// `Bus` link publishes to, hands each Event to the vendored forwarder's
// `forwardedNudge`, as `NudgeForwarder` does on a stage, and the Nudge goes
// out on a local MQTT-over-WebSocket broker (aedes) at `/mqtt`, where IoT
// has its own, which accepts any connection and lets browsers only
// subscribe. Nothing else hears the Events, and nothing replays: a page
// hears only what's published after it subscribes. The Events it accepted
// are listed at `GET /__test/events`, for a spec to check what a write
// announced. Runs under `tsx`.

import type { Server } from "node:https";

import { topicFor } from "@poc/nudge";
import { forwardedNudge } from "@poc/nudge/server";
import { readBody, type StubContext } from "@poc/stub/stub";
import { Aedes } from "aedes";
import { createWebSocketStream, WebSocketServer } from "ws";

import { nudgesTopicPrefix } from "./config.ts";

const broker = await Aedes.createBroker({
  // Browsers can't publish, as on IoT.
  authorizePublish: (_client, _packet, callback) =>
    callback(new Error("Only the forwarder publishes Nudges")),
});

/** Serves the broker over WebSockets at `/mqtt` on the stub's server. */
export function attachBroker(server: Server) {
  const sockets = new WebSocketServer({ server, path: "/mqtt" });
  sockets.on("connection", (socket, request) => {
    broker.handle(createWebSocketStream(socket), request);
  });
}

/** Publishes `payload` to whoever subscribes to `topic`. */
function publish(topic: string, payload: Buffer) {
  return new Promise<void>((resolve, reject) =>
    broker.publish(
      { cmd: "publish", topic, payload, qos: 0, retain: false, dup: false },
      (error) => (error ? reject(error) : resolve()),
    ),
  );
}

/** A `PutEvents` entry, as Track's EventBridge publisher sends it. */
interface Entry {
  Source?: string;
  DetailType?: string;
  Detail?: string;
}

/** Every Event the Bus has accepted since the stub started, oldest first. */
const accepted: Entry[] = [];

/** Publishes an Event as its Nudge, if the forwarder makes one of it. */
async function forward(entry: Entry) {
  const forwarded = forwardedNudge({
    source: entry.Source ?? "",
    "detail-type": entry.DetailType ?? "",
    detail: JSON.parse(entry.Detail ?? "{}"),
  });
  if (!forwarded) return;
  await publish(
    topicFor(nudgesTopicPrefix, forwarded.app),
    Buffer.from(JSON.stringify(forwarded.nudge)),
  );
}

/**
 * Answers EventBridge's `PutEvents`, accepting every entry, then forwards
 * each once the answer has gone, as the Bus does after accepting it. True
 * when it answered the request.
 */
export async function putEvents(ctx: StubContext) {
  if (
    ctx.method !== "POST" ||
    ctx.get("X-Amz-Target") !== "AWSEvents.PutEvents"
  ) {
    return false;
  }
  const { Entries = [] } = JSON.parse((await readBody(ctx)) || "{}") as {
    Entries?: Entry[];
  };
  ctx.status = 200;
  ctx.type = "application/x-amz-json-1.1";
  ctx.body = JSON.stringify({
    FailedEntryCount: 0,
    Entries: Entries.map((_, index) => ({ EventId: `track-e2e-${index}` })),
  });
  accepted.push(...Entries);
  ctx.res.once("finish", () => {
    for (const entry of Entries) {
      forward(entry).catch((error) =>
        console.error("Couldn't forward an Event as a Nudge, dropped:", error),
      );
    }
  });
  return true;
}

/**
 * Answers `GET /__test/events` with the Events the Bus has accepted, each
 * as `{ source, detailType, detail }`, oldest first. True when it answered
 * the request.
 */
export async function acceptedEvents(ctx: StubContext) {
  if (ctx.method !== "GET" || ctx.path !== "/__test/events") return false;
  ctx.status = 200;
  ctx.type = "application/json";
  ctx.body = JSON.stringify(
    accepted.map((entry) => ({
      source: entry.Source,
      detailType: entry.DetailType,
      detail: JSON.parse(entry.Detail ?? "{}") as unknown,
    })),
  );
  return true;
}
