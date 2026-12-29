// The stub's Realtime (ADR 0016): a local MQTT-over-WebSocket broker
// (aedes) at `/mqtt`, where IoT has its own, that accepts any connection and
// lets browsers only subscribe, as the authoriser does. Servers publish to
// it with IoT's data-plane `POST /topics/{topic}`, and the stub's forwarder
// step publishes each owning App's Event as a Nudge, as `NudgeForwarder` does.
// Nothing replays: a page hears only what's published after it subscribes.

import type { Server } from "node:https";

import { Aedes } from "aedes";
import { forwardedNudge, type ForwardedEnvelope } from "@poc/nudge/server";
import { topicFor } from "@poc/nudge";
import { createWebSocketStream, WebSocketServer } from "ws";

import { nudgesTopicPrefix } from "./config.ts";

const broker = await Aedes.createBroker({
  // Browsers can't publish, as on IoT.
  authorizePublish: (_client, _packet, callback) =>
    callback(new Error("Only servers publish Nudges")),
});

export function attachBroker(server: Server) {
  const sockets = new WebSocketServer({ server, path: "/mqtt" });
  sockets.on("connection", (socket, request) => {
    broker.handle(createWebSocketStream(socket), request);
  });
}

function publish(topic: string, payload: Buffer) {
  return new Promise<void>((resolve, reject) =>
    broker.publish(
      { cmd: "publish", topic, payload, qos: 0, retain: false, dup: false },
      (error) => (error ? reject(error) : resolve()),
    ),
  );
}

export async function topics(
  method: string,
  path: string,
  body: () => Promise<Buffer>,
) {
  if (method !== "POST" || !path.startsWith("/topics/")) return undefined;
  const topic = decodeURIComponent(path.slice("/topics/".length));
  await publish(topic, await body());
  return { status: 200, body: {} };
}

export async function forward(envelope: ForwardedEnvelope) {
  const forwarded = forwardedNudge(envelope);
  if (!forwarded) return;
  await publish(
    topicFor(nudgesTopicPrefix, forwarded.app),
    Buffer.from(JSON.stringify(forwarded.nudge)),
  );
}
