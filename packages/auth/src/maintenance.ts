/**
 * The Maintenance switch's reader (ADR 0048): whether an App, or the Shell,
 * is shut to every User, and the entry that shuts it. Framework-neutral:
 * `maintenanceReader` serves each package's maintenance middleware or proxy
 * step, and the Shell's navigation; `writerPaused` serves each background
 * writer's Lambda (a buffered subscriber, an outbox sweep, a scheduled job),
 * which stands down while its App is under Maintenance.
 */

import {
  GetParameterCommand,
  ParameterNotFound,
  SSMClient,
} from "@aws-sdk/client-ssm";
import type { AppSlug } from "@poc/chrome/apps";

/** One entry in the switch: when it started, and what the page says. */
export type MaintenanceEntry = {
  /** When Maintenance started, as an ISO 8601 time. */
  since: string;
  /** When it's expected to end, as an ISO 8601 time, if the operator said. */
  until?: string;
  /** What the maintenance page tells Users, if the operator said. */
  message?: string;
};

/**
 * One announcement of Planned Maintenance (ADR 0054): when it's due to
 * start, and what the banner says. It shuts nothing by itself.
 */
export type PlannedEntry = {
  /** When Maintenance is due to start, as an ISO 8601 time. */
  at: string;
  /** When it's expected to end, as an ISO 8601 time, if the operator said. */
  until?: string;
  /** What the banner adds, if the operator said. */
  message?: string;
};

/** What's planned: the whole suite's announcement, and each App's by slug. */
export type Planned = {
  suite?: PlannedEntry;
  apps: Record<string, PlannedEntry>;
};

/**
 * The switch's value, as JSON in `POC_MAINTENANCE` or the platform's
 * `maintenance` parameter: the whole suite's entry, and each App's by slug;
 * and, under `planned`, the announcements of Planned Maintenance (ADR 0054)
 * in the same shape, which put nothing under Maintenance. Older vendored
 * readers drop `planned`, so it never shuts anything early on them.
 */
export type MaintenanceSwitch = {
  suite?: MaintenanceEntry;
  apps?: Record<string, MaintenanceEntry>;
  planned?: {
    suite?: PlannedEntry;
    apps?: Record<string, PlannedEntry>;
  };
};

/**
 * Reads the switch's raw value: its JSON, or undefined when it has none.
 * Rejects when it can't be read.
 */
export type MaintenanceFetch = () => Promise<string | undefined>;

/** How long a value is kept before it's read again. */
const ttl = 30_000;

type Env = Record<string, string | undefined>;

/**
 * Where the switch comes from: `POC_MAINTENANCE`, the same JSON, when it's
 * set (in Isolation, e2e and tests); otherwise the platform's parameter,
 * named by `POC_MAINTENANCE_PARAMETER`, read through `ssm`; and without
 * either, nowhere, so nothing is under Maintenance. A parameter that doesn't
 * exist has no value; any other failure rejects, and the reader fails open.
 */
export function maintenanceSource(
  env: Env = process.env,
  ssm?: Pick<SSMClient, "send">,
): MaintenanceFetch {
  const value = env.POC_MAINTENANCE;
  if (value !== undefined) return async () => value;
  const name = env.POC_MAINTENANCE_PARAMETER;
  if (!name) return async () => undefined;
  let client = ssm;
  return async () => {
    client ??= new SSMClient({});
    try {
      const { Parameter } = await client.send(
        new GetParameterCommand({ Name: name }),
      );
      return Parameter?.Value;
    } catch (error) {
      if (error instanceof ParameterNotFound) return undefined;
      throw error;
    }
  };
}

/**
 * A reader of the switch, caching its value for 30 s. It fails open: when a
 * read fails, it keeps its last value, or puts nothing under Maintenance if
 * it has none, and reads again 30 s later.
 */
export function maintenanceReader({
  fetch,
  now = Date.now,
  local = fetch === undefined && process.env.POC_MAINTENANCE !== undefined,
}: {
  fetch?: MaintenanceFetch;
  now?: () => number;
  /**
   * Whether `fetch` reads `POC_MAINTENANCE`, not the switch's parameter,
   * so the maintenance page can say `npm run maintenance` can't change it.
   */
  local?: boolean;
} = {}) {
  const source = fetch ?? maintenanceSource();
  let value: MaintenanceSwitch = {};
  let readAt: number | undefined;
  let reading: Promise<MaintenanceSwitch> | undefined;

  async function read(): Promise<MaintenanceSwitch> {
    try {
      value = parseMaintenanceSwitch(await source());
    } catch (error) {
      console.error("Couldn't read the Maintenance switch", error);
    }
    readAt = now();
    return value;
  }

  function current(): Promise<MaintenanceSwitch> {
    if (readAt !== undefined && now() - readAt < ttl) {
      return Promise.resolve(value);
    }
    reading ??= read().finally(() => {
      reading = undefined;
    });
    return reading;
  }

  return {
    /** Whether this server's switch is `POC_MAINTENANCE`, not the parameter. */
    local,
    /** The entry the Shell is under: the suite's only. */
    async shell(): Promise<MaintenanceEntry | undefined> {
      return (await current()).suite;
    },
    /** The entry the App `slug` is under: the suite's, else its own. */
    async app(slug: string): Promise<MaintenanceEntry | undefined> {
      const { suite, apps } = await current();
      return suite ?? apps?.[slug];
    },
    /**
     * Each App under its own entry, by slug, for the Shell's navigation.
     * Not the suite's: under that, the Shell shows nothing else.
     */
    async apps(): Promise<Record<string, MaintenanceEntry>> {
      return (await current()).apps ?? {};
    },
    /**
     * What's planned (ADR 0054): the suite's announcement and each App's,
     * for the Shell's banner and navigation. Puts nothing under Maintenance.
     */
    async planned(): Promise<Planned> {
      const { planned } = await current();
      return {
        ...(planned?.suite && { suite: planned.suite }),
        apps: planned?.apps ?? {},
      };
    },
    /**
     * What's planned for the App `slug`: the suite's announcement and its
     * own, each as it is, neither winning, since they may be different
     * windows.
     */
    async plannedFor(
      slug: string,
    ): Promise<{ suite?: PlannedEntry; app?: PlannedEntry }> {
      const { planned } = await current();
      const app = planned?.apps?.[slug];
      return {
        ...(planned?.suite && { suite: planned.suite }),
        ...(app && { app }),
      };
    },
  };
}

export type MaintenanceReader = ReturnType<typeof maintenanceReader>;

/**
 * Whose background writers they are: an App's, by its slug, or the
 * Shell's. `infra/writers.ts` has a row for each.
 */
export type WriterOwner = AppSlug | "shell";

/**
 * Whether the background writers of `owner` stand down now (ADR 0048): an
 * App's, by its slug, under its own entry or the suite's; the Shell's
 * (`"shell"`), under the suite's only. The one way a Lambda checks the
 * switch: `bufferedHandler`, `subscriberHandler`, `sweepHandler` and
 * `unlessPaused` (`@poc/events/server`) each take it as `paused`. Make it
 * once, at the module's top, so the container keeps `reader`'s 30 s cache,
 * which by default reads the switch the environment names
 * (`maintenanceSource`). Fails open, as the reader does.
 */
export function writerPaused(
  owner: WriterOwner,
  reader: MaintenanceReader = maintenanceReader(),
): () => Promise<boolean> {
  return async () =>
    (await (owner === "shell" ? reader.shell() : reader.app(owner))) !==
    undefined;
}

/**
 * The switch from its JSON, keeping only well-formed entries. Throws when
 * it isn't a JSON object.
 */
export function parseMaintenanceSwitch(
  json: string | undefined,
): MaintenanceSwitch {
  if (json === undefined || json.trim() === "") return {};
  const raw: unknown = JSON.parse(json);
  if (!isObject(raw)) throw new Error("The Maintenance switch isn't an object");
  const parsed: MaintenanceSwitch = entries(raw, entry);
  if (isObject(raw.planned)) {
    const planned = entries(raw.planned, plannedEntry);
    if (planned.suite || planned.apps) parsed.planned = planned;
  }
  return parsed;
}

/** `raw`'s `suite` and `apps` entries, keeping those `read` makes out. */
function entries<Entry>(
  raw: Record<string, unknown>,
  read: (value: unknown) => Entry | undefined,
): { suite?: Entry; apps?: Record<string, Entry> } {
  const parsed: { suite?: Entry; apps?: Record<string, Entry> } = {};
  const suite = read(raw.suite);
  if (suite) parsed.suite = suite;
  if (isObject(raw.apps)) {
    const apps = Object.entries(raw.apps).flatMap(([slug, value]) => {
      const app = read(value);
      return app ? [[slug, app] as const] : [];
    });
    if (apps.length > 0) parsed.apps = Object.fromEntries(apps);
  }
  return parsed;
}

function entry(value: unknown): MaintenanceEntry | undefined {
  if (!isObject(value) || typeof value.since !== "string") return undefined;
  return { since: value.since, ...details(value) };
}

function plannedEntry(value: unknown): PlannedEntry | undefined {
  if (!isObject(value) || typeof value.at !== "string") return undefined;
  return { at: value.at, ...details(value) };
}

/** An entry's `until` and `message`, where they're strings. */
function details(value: Record<string, unknown>) {
  return {
    ...(typeof value.until === "string" && { until: value.until }),
    ...(typeof value.message === "string" && { message: value.message }),
  };
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
