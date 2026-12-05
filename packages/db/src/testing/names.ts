import { randomBytes } from "node:crypto";

/**
 * Test databases are `<app>_test_<ms>_<random>_…`: the time a run started
 * keeps it apart from concurrent runs and tells a crashed run's leftovers
 * from a live one's.
 */
export function newRunId(): string {
  return `${Date.now()}_${randomBytes(2).toString("hex")}`;
}

export function runPrefix(app: string, runId: string): string {
  return `${app}_test_${runId}_`;
}

export function templateName(app: string, runId: string): string {
  return `${runPrefix(app, runId)}tpl`;
}

export function copyName(app: string, runId: string): string {
  return `${runPrefix(app, runId)}${randomBytes(3).toString("hex")}`;
}

/** When the run that made `database` started, if it's one of `app`'s test databases. */
export function startedAt(app: string, database: string): number | undefined {
  const match = new RegExp(`^${app}_test_(\\d+)_`).exec(database);
  return match ? Number(match[1]) : undefined;
}
