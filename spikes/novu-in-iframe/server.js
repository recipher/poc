// Two sites: the "Shell" on localhost:4801 frames the "App" on 127.0.0.1:4802,
// so the App's frame is cross-site, as an App under the real Shell is.
import { createServer } from "node:http";
import { createHmac } from "node:crypto";
import { readFile } from "node:fs/promises";

const api = "https://eu.api.novu.co";
const secret = process.env.NOVU_SECRET_KEY;
const appId = process.env.NOVU_APPLICATION_IDENTIFIER;
const workflow = process.env.NOVU_WORKFLOW ?? "record-changed";
if (!secret || !appId)
  throw new Error(
    "Set NOVU_SECRET_KEY and NOVU_APPLICATION_IDENTIFIER in .env",
  );

export const subscriberId =
  process.env.NOVU_SUBSCRIBER_ID ?? "spike-iframe-subscriber";

async function novu(path, body) {
  const res = await fetch(api + path, {
    method: "POST",
    headers: {
      Authorization: `ApiKey ${secret}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
  return { status: res.status, body: await res.json().catch(() => null) };
}

export const trigger = (n) =>
  novu("/v1/events/trigger", {
    name: workflow,
    to: { subscriberId },
    payload: { subject: `Spike ${n}`, body: `Spike notification ${n}` },
    transactionId: `spike-${Date.now()}-${n}`,
  });

const json = (res, status, body) =>
  res
    .writeHead(status, { "Content-Type": "application/json" })
    .end(JSON.stringify(body));

createServer(async (req, res) => {
  const url = new URL(req.url, "http://x");
  const mode = url.searchParams.get("mode") ?? "hash";
  // From localhost, frame 127.0.0.1 (cross-site, stricter than the Shell);
  // from shell.poc.localhost, frame app.poc.localhost (same-site, cross-origin,
  // as the Shell frames its Apps under poc.localhost and testglobal.net).
  const app = req.headers.host.endsWith(".poc.localhost:4801")
    ? "http://app.poc.localhost:4802"
    : "http://127.0.0.1:4802";
  res.end(`<!doctype html><title>Shell</title><h1>Shell</h1>
<iframe id="app" src="${app}/?mode=${mode}" width="900" height="500"></iframe>`);
}).listen(4801);

createServer(async (req, res) => {
  const url = new URL(req.url, "http://x");
  if (url.pathname === "/client.js")
    return res
      .writeHead(200, { "Content-Type": "text/javascript" })
      .end(await readFile("public/client.js"));
  if (url.pathname === "/config")
    return json(res, 200, {
      applicationIdentifier: appId,
      subscriberId,
      subscriberHash: createHmac("sha256", secret)
        .update(subscriberId)
        .digest("hex"),
    });
  if (url.pathname === "/token" && req.method === "POST") {
    const r = await novu(
      `/v2/subscribers/${encodeURIComponent(subscriberId)}/tokens`,
      { expiresIn: 3600 },
    );
    const token = r.body?.data?.token ?? r.body?.token;
    return token ? json(res, 200, { token }) : json(res, 502, r);
  }
  if (url.pathname === "/trigger" && req.method === "POST")
    return json(res, 200, await trigger(url.searchParams.get("n") ?? "1"));
  res.writeHead(200, { "Content-Type": "text/html" })
    .end(`<!doctype html><title>App</title>
<pre id="log"></pre><script type="module" src="/client.js"></script>`);
}).listen(4802);

console.log(
  "Shell http://localhost:4801/?mode=hash|token  App http://127.0.0.1:4802",
);
