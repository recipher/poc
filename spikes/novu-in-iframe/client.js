// The App's page, in the Shell's iframe: opens an Inbox session, lists, and
// listens. Results go on window.spike for run.js to read.
import { Novu } from "@novu/js";

const spike = (window.spike = { events: [], errors: [] });
const log = (...a) => {
  document.getElementById("log").textContent +=
    a.map((x) => JSON.stringify(x)).join(" ") + "\n";
};
const mode = new URLSearchParams(location.search).get("mode") ?? "hash";
const config = await (await fetch("/config")).json();

const common = {
  applicationIdentifier: config.applicationIdentifier,
  apiUrl: "https://eu.api.novu.co",
  socketUrl: "wss://eu.socket.novu.co",
};
const novu =
  mode === "token"
    ? new Novu({
        ...common,
        subscriber: config.subscriberId,
        tokenEndpoint: "/token",
      })
    : new Novu({
        ...common,
        subscriber: config.subscriberId,
        // `badhash` proves Novu refuses a wrong hash once HMAC is on.
        subscriberHash:
          mode === "badhash" ? "0".repeat(64) : config.subscriberHash,
      });

for (const name of [
  "notifications.notification_received",
  "notifications.unread_count_changed",
  "notifications.unseen_count_changed",
  "session.initialize.resolved",
]) {
  novu.on(name, (e) => {
    const event = {
      name,
      result: e.result?.id
        ? { id: e.result.id, subject: e.result.subject }
        : (e.result ?? e.data ?? null),
    };
    spike.events.push(event);
    log(event);
  });
}

const list = await novu.notifications.list({ limit: 5 });
if (list.error) spike.errors.push(String(list.error.message ?? list.error));
spike.list =
  list.data?.notifications?.map((n) => ({
    id: n.id,
    subject: n.subject,
    read: n.isRead,
  })) ?? null;
const count = await novu.notifications.count({ read: false });
spike.unread = count.data?.count ?? null;
if (count.error) spike.errors.push(String(count.error.message ?? count.error));
spike.cookieWrite = (() => {
  document.cookie = "spike=1; SameSite=None; Secure";
  return document.cookie.includes("spike=1");
})();
spike.ready = true;
log({ mode, list: spike.list, unread: spike.unread, errors: spike.errors });
