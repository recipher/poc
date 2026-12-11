/**
 * The Maintenance switch's value (ADR 0048) and its parsing, apart from the
 * reader so a browser can parse what's planned (ADR 0054) without the
 * reader's AWS SDK. `@poc/auth/maintenance` re-exports it.
 */

import type { Planned, PlannedEntry } from "@poc/chrome/planned-maintenance";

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

/**
 * What `value` has planned, in the reader's shape: the suite's
 * announcement, if any, and each App's, none being an empty `apps`.
 */
export function plannedOf({ planned }: MaintenanceSwitch): Planned {
  return {
    ...(planned?.suite && { suite: planned.suite }),
    apps: planned?.apps ?? {},
  };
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
