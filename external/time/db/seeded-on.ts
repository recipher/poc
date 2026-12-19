import { testDb } from "@poc/db/testing";
import type { Kysely } from "kysely";
import { beforeAll, vi } from "vitest";

import { seedRecords } from "./seed-records.ts";
import type { DB } from "./types.ts";

/** One of Time's seeds, or a test's own setup, run on `today`. */
type Seed = (db: Kysely<DB>, today: string) => Promise<unknown>;

/**
 * Seeds the test file's database on `today`, in the file's `beforeAll`:
 * Time's records (`seedRecords`), or each of `seeds` in turn. Call it at
 * the top level of a dated seed test, with `await`.
 *
 * Gives the database, as its owner; the `console.warn` spy, which stays
 * on for the file's other cases; and what the seeds warned of, once
 * they've run.
 */
export async function seededOn(today: string, ...seeds: Seed[]) {
  const owner = await testDb<DB>({ owner: true });
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  let warned: string[] = [];
  beforeAll(async () => {
    for (const seed of seeds.length === 0 ? [seedRecords] : seeds) {
      await seed(owner, today);
    }
    warned = warn.mock.calls.map(([line]) => String(line));
  });
  return {
    owner,
    warn,
    /** What the seeds warned of, a line each. */
    warned: () => warned,
  };
}
