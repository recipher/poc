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
  /**
   * When the listener's page rendered its data, in ms: by default, when it
   * starts listening, as after a client-side navigation. A page hydrating
   * server-rendered data gives the navigation's start.
   */
  renderedAt?: number;
}

/** Whether `nudge` is about something `listener` shows. */
function shows(listener: Listener, nudge: Nudge): boolean {
  return (
    listener.kinds.includes(nudge.kind) &&
    (listener.id === undefined || listener.id === nudge.id)
  );
}

/**
 * Why the client revalidates the page: for Nudges it heard or may have
 * missed, about records the App copies, or after a reconnect, when anything
 * on the page may be out of date.
 */
export type RevalidationCause = "nudge" | "reconnect";

export interface NudgeClientOptions {
  /** A token for the App's topic, or `undefined` if refused. */
  fetchGrant: () => Promise<NudgeGrant | undefined>;
  connect: Connect;
  /** Fetches the page's data again. */
  revalidate: (cause: RevalidationCause) => Promise<void> | void;
  onStatus?: (status: NudgeStatus) => void;
  /** Whether the tab is hidden, and when that changes: the document's. */
  visibility?: Visibility;
}

/** The tab's visibility, as `document` gives it. */
export interface Visibility {
  readonly hidden: boolean;
  /** Calls `listener` when `hidden` changes. Returns a function to stop. */
  onChange(listener: () => void): () => void;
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

/** How long after rendering the first connect may be without revalidating. */
export const firstConnectGrace = 2_000;

/**
 * How long a dropped connection waits before reconnecting. It doubles on
 * each drop until a connection opens, up to `maxReconnectDelay`, so a
 * broken authoriser or network doesn't hot-loop.
 */
export const reconnectDelay = 1_000;
export const maxReconnectDelay = 60_000;

export function createNudgeClient({
  fetchGrant,
  connect,
  revalidate,
  onStatus,
  visibility = documentVisibility(),
}: NudgeClientOptions): NudgeClient {
  const listeners = new Set<Listener & { renderedAt: number }>();
  let started = false;
  let closed = false;
  let connection: NudgeConnection | undefined;

  function status(next: NudgeStatus) {
    onStatus?.(next);
  }

  // At most one revalidation runs and one waits: a burst of Nudges while one
  // runs needs only one more after it, which sees all of them.
  // A hidden tab defers it, and revalidates once on being shown. One that
  // stands for several is for a reconnect if any of them was.
  let running = false;
  let waiting: RevalidationCause | undefined;
  let deferred: RevalidationCause | undefined;

  function requestRevalidation(cause: RevalidationCause) {
    if (visibility.hidden) {
      if (deferred !== "reconnect") deferred = cause;
      return;
    }
    if (running) {
      if (waiting !== "reconnect") waiting = cause;
      return;
    }
    void runRevalidation(cause);
  }

  async function runRevalidation(cause: RevalidationCause) {
    running = true;
    try {
      await revalidate(cause);
    } catch {
      // The framework shows its own errors; the next Nudge tries again.
    } finally {
      running = false;
    }
    if (waiting) {
      const next = waiting;
      waiting = undefined;
      requestRevalidation(next);
    }
  }

  const stopWatching = visibility.onChange(() => {
    if (visibility.hidden || !deferred) return;
    const cause = deferred;
    deferred = undefined;
    requestRevalidation(cause);
  });

  // A connection drops when the network does, and when IoT ends it at an
  // hour. A reconnect needs a fresh token, which the token route refuses
  // once the Session has ended: then the client stops.
  //
  // Once nothing listens, it shuts down: no connection, no reconnecting.
  // Each start, and each attempt within it, counts up `attempt`, so what an
  // earlier one hears late is ignored.
  let connected = false;
  let attempt = 0;
  let delay = reconnectDelay;
  let timer: ReturnType<typeof setTimeout> | undefined;

  function start() {
    started = true;
    connected = false;
    delay = reconnectDelay;
    void open();
  }

  function stop() {
    started = false;
    attempt++;
    clearTimeout(timer);
    connection?.close();
    connection = undefined;
    waiting = undefined;
    deferred = undefined;
    status("closed");
  }

  async function open() {
    const current = ++attempt;
    const live = () => current === attempt && !closed;
    status("connecting");
    let grant: NudgeGrant | undefined;
    try {
      grant = await fetchGrant();
    } catch {
      // Offline, say: not a refusal, so try again.
      if (live()) retry();
      return;
    }
    if (!live()) return;
    if (!grant) return status("refused");
    connection = connect(grant, {
      onConnect() {
        if (!live()) return;
        status("connected");
        delay = reconnectDelay;
        const reconnected = connected;
        connected = true;
        // A Nudge sent while disconnected was missed, and nothing replays
        // it. Nor one sent between rendering and first connecting, though
        // within ~2 s that's unlikely enough to skip. The earliest-rendered
        // listener's data is the oldest the page shows.
        const renderedAt = Math.min(
          ...[...listeners].map((listener) => listener.renderedAt),
        );
        if (reconnected || Date.now() - renderedAt > firstConnectGrace) {
          requestRevalidation(reconnected ? "reconnect" : "nudge");
        }
      },
      onNudge(nudge) {
        if (!live()) return;
        const shown = [...listeners].some((listener) => shows(listener, nudge));
        if (shown) requestRevalidation("nudge");
      },
      onClose() {
        if (!live()) return;
        attempt++;
        connection = undefined;
        retry();
      },
    });
  }

  function retry() {
    status("closed");
    timer = setTimeout(() => void open(), delay);
    delay = Math.min(delay * 2, maxReconnectDelay);
  }

  return {
    listen(listener) {
      const listening = {
        ...listener,
        renderedAt: listener.renderedAt ?? Date.now(),
      };
      listeners.add(listening);
      if (!started && !closed) start();
      return () => {
        listeners.delete(listening);
        // A navigation stops the old page's listeners and starts the new
        // page's together: wait for those before shutting down.
        queueMicrotask(() => {
          if (started && listeners.size === 0) stop();
        });
      };
    },
    close() {
      closed = true;
      stopWatching();
      clearTimeout(timer);
      connection?.close();
    },
  };
}

/** The document's visibility; always visible where there's no document. */
export function documentVisibility(): Visibility {
  if (typeof document === "undefined") {
    return { hidden: false, onChange: () => () => {} };
  }
  return {
    get hidden() {
      return document.hidden;
    },
    onChange(listener) {
      document.addEventListener("visibilitychange", listener);
      return () => document.removeEventListener("visibilitychange", listener);
    },
  };
}

/**
 * Fetches a grant from the App's token route, `undefined` if refused. Any
 * other failure, such as a 5xx or a cold start's 502, throws, so the client
 * tries again with backoff, as when offline.
 */
export async function fetchGrant(): Promise<NudgeGrant | undefined> {
  const response = await fetch("/nudges/token", {
    redirect: "manual",
    credentials: "same-origin",
    headers: { Accept: "application/json" },
  });
  if (refused(response)) return undefined;
  if (!response.ok) {
    throw new Error(`The Nudge token route answered ${response.status}`);
  }
  return (await response.json()) as NudgeGrant;
}

/**
 * What the token route answers a page that may not connect: the auth
 * middleware's redirect when signed out (redirects aren't followed, so a
 * 3xx in Node and an opaque redirect in the browser), 401 or 403, and 404
 * when there's no `Realtime` to connect to.
 */
function refused(response: Response): boolean {
  return (
    response.type === "opaqueredirect" ||
    (response.status >= 300 && response.status < 400) ||
    [401, 403, 404].includes(response.status)
  );
}

/**
 * Connects to IoT (or e2e's broker) over MQTT on WebSockets, as SST's
 * browser example does: the token as the password, for the authoriser, and
 * an empty username. MQTT 3.1.1, which both accept. mqtt.js doesn't
 * reconnect by itself, since a reconnect needs a fresh token: it reports
 * the close, and the client core reconnects. It's loaded on first use, in
 * the browser only: its default export is Node's.
 */
export const mqttConnect: Connect = (grant, handlers) => {
  let closed = false;
  let client: { end(force?: boolean): void } | undefined;

  void import("mqtt").then(
    ({ connect }) => {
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
          // Unsubscribed, it would hear nothing: end it, and reconnect.
          if (error) mqtt.end(true);
          else handlers.onConnect();
        });
      });
      mqtt.on("message", (_topic, payload) => {
        const parsed = nudgeSchema.safeParse(
          safeJson(new TextDecoder().decode(payload)),
        );
        if (parsed.success) handlers.onNudge(parsed.data);
      });
      mqtt.on("close", () => handlers.onClose());
    },
    () => handlers.onClose(),
  );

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
