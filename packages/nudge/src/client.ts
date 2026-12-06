/**
 * `@poc/nudge`'s framework-neutral browser core (ADR 0009, ADR 0016): one
 * connection per page to its App's topic, and the listeners that say which
 * kinds of record they show. A Nudge of a kind some listener shows
 * revalidates the page. Framework adapters (`@poc/nudge/react-router`)
 * supply `revalidate`; the browser's `fetchGrant` and `connect` are below.
 */
import {
  nudge as nudgeSchema,
  type Nudge,
  type NudgeGrant,
  type NudgeKind,
} from "./index.ts";

/** Where the client is: shown on the page for e2e to wait on. */
export type NudgeStatus = "connecting" | "connected" | "refused" | "closed";

/** What a connection tells the client. */
export interface ConnectionHandlers {
  /** Connected and subscribed: Nudges will arrive from now on. */
  onConnect(): void;
  onNudge(nudge: Nudge): void;
  onClose(): void;
}

export interface NudgeConnection {
  close(): void;
}

/** Opens a connection to the grant's URL, subscribed to its topic. */
export type Connect = (
  grant: NudgeGrant,
  handlers: ConnectionHandlers,
) => NudgeConnection;

/** What a listener shows, so which Nudges revalidate it. */
export interface Listener {
  kinds: readonly NudgeKind[];
  /** The one record a detail page shows: Nudges for others pass it by. */
  id?: string;
}

/** Whether `nudge` is about something `listener` shows. */
function shows(listener: Listener, nudge: Nudge): boolean {
  return (
    listener.kinds.includes(nudge.kind) &&
    (listener.id === undefined || listener.id === nudge.id)
  );
}

export interface NudgeClientOptions {
  /** A token for the App's topic, or `undefined` if refused. */
  fetchGrant: () => Promise<NudgeGrant | undefined>;
  connect: Connect;
  /** Fetches the page's data again. */
  revalidate: () => Promise<void> | void;
  onStatus?: (status: NudgeStatus) => void;
}

export interface NudgeClient {
  /**
   * Revalidates the page on Nudges of `listener`'s kinds, connecting on the
   * first listener. Returns a function that stops listening.
   */
  listen(listener: Listener): () => void;
  /** Closes the connection; the client listens no more. */
  close(): void;
}

export function createNudgeClient({
  fetchGrant,
  connect,
  revalidate,
  onStatus,
}: NudgeClientOptions): NudgeClient {
  const listeners = new Set<Listener>();
  let started = false;
  let closed = false;
  let connection: NudgeConnection | undefined;

  function status(next: NudgeStatus) {
    onStatus?.(next);
  }

  async function start() {
    status("connecting");
    const grant = await fetchGrant().catch(() => undefined);
    if (closed) return;
    if (!grant) return status("refused");
    connection = connect(grant, {
      onConnect: () => status("connected"),
      onNudge(nudge) {
        const shown = [...listeners].some((listener) => shows(listener, nudge));
        if (shown) void revalidate();
      },
      onClose: () => status("closed"),
    });
  }

  return {
    listen(listener) {
      listeners.add(listener);
      if (!started) {
        started = true;
        void start();
      }
      return () => listeners.delete(listener);
    },
    close() {
      closed = true;
      connection?.close();
    },
  };
}

/**
 * Fetches a grant from the App's token route, `undefined` if refused.
 * Signed out, the auth middleware answers a fetch with a redirect to the
 * same URL, so redirects aren't followed: anything but a 2xx is a refusal.
 */
export async function fetchGrant(
  path = "/nudges/token",
): Promise<NudgeGrant | undefined> {
  const response = await fetch(path, {
    redirect: "manual",
    credentials: "same-origin",
    headers: { Accept: "application/json" },
  });
  if (!response.ok) return undefined;
  return (await response.json()) as NudgeGrant;
}

/**
 * Connects to IoT (or e2e's broker) over MQTT on WebSockets, as SST's
 * browser example does: the token as the password, for the authoriser, and
 * an empty username. MQTT 3.1.1, which both accept. mqtt.js doesn't
 * reconnect by itself, since a reconnect needs a fresh token. It's loaded
 * on first use, in the browser only: its default export is Node's.
 */
export const mqttConnect: Connect = (grant, handlers) => {
  let closed = false;
  let client: { end(force?: boolean): void } | undefined;

  void import("mqtt").then(({ connect }) => {
    if (closed) return;
    const mqtt = connect(grant.url, {
      protocolVersion: 4,
      reconnectPeriod: 0,
      username: "",
      password: grant.token,
      clientId: `client_${crypto.randomUUID().replaceAll("-", "")}`,
    });
    client = mqtt;
    mqtt.on("connect", () => {
      mqtt.subscribe(grant.topic, { qos: 0 }, (error) => {
        if (!error) handlers.onConnect();
      });
    });
    mqtt.on("message", (_topic, payload) => {
      const parsed = nudgeSchema.safeParse(
        safeJson(new TextDecoder().decode(payload)),
      );
      if (parsed.success) handlers.onNudge(parsed.data);
    });
    mqtt.on("close", () => handlers.onClose());
  });

  return {
    close() {
      closed = true;
      client?.end(true);
    },
  };
};

function safeJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}
