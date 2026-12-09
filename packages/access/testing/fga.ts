// Stands in for `app/lib/fga.server.ts`, Access's FGA, in route handlers'
// tests: `vi.mock(".../lib/fga.server", () => fgaFor(["alice@example.com"]))`,
// and for FGA's store behind Access's writer, in the Subscriber's tests.

import { fakeAsker } from "@poc/fga/testing";

import type { TupleClient, TupleKey } from "../app/lib/email-change.server";

/**
 * Access's FGA, where only `administrators` (their emails) may view Access,
 * as FGA's Administrators can.
 */
export function fgaFor(administrators: readonly string[]) {
  return {
    fga: {
      asker: (email: string) =>
        fakeAsker(
          administrators.includes(email) ? { "app:access": ["can_view"] } : {},
        ),
    },
  };
}

/** A Read asked of the fake store: its tuple and consistency. */
export interface FgaRead {
  tuple: TupleKey;
  consistency?: string;
}

/** A Write asked of the fake store: what it wrote and deleted. */
export interface FgaWrite {
  writes: TupleKey[];
  deletes: TupleKey[];
}

const same = (a: TupleKey) => (b: TupleKey) =>
  a.user === b.user && a.relation === b.relation && a.object === b.object;

/** A fake FGA store: what it holds, what it was asked, and its client. */
export interface FakeFgaStore {
  tuples: TupleKey[];
  reads: FgaRead[];
  writes: FgaWrite[];
  refuse: boolean;
  client: TupleClient;
}

/**
 * A fake FGA store holding `tuples`, behind a {@link TupleClient}, as
 * OpenFGA's: a Read finds the tuple asked for, and a Write is atomic,
 * refusing a duplicate write or a missing delete unless told to ignore it.
 * Set `refuse` to make every Write fail, as when FGA is down.
 */
export function fakeFgaStore(tuples: TupleKey[] = []): FakeFgaStore {
  const store: FakeFgaStore = {
    tuples: [...tuples],
    reads: [],
    writes: [],
    refuse: false,
    client: {
      async read(tuple, options) {
        store.reads.push({ tuple, consistency: options?.consistency });
        return {
          tuples: store.tuples.filter(same(tuple)).map((key) => ({ key })),
        };
      },
      async write({ writes = [], deletes = [] }, options) {
        if (store.refuse) throw new Error("FGA refused the write (fake).");
        const ignoreDuplicates =
          options?.conflict?.onDuplicateWrites === "ignore";
        const ignoreMissing = options?.conflict?.onMissingDeletes === "ignore";
        for (const tuple of writes) {
          if (store.tuples.some(same(tuple)) && !ignoreDuplicates) {
            throw new Error("Duplicate write (fake).");
          }
        }
        for (const tuple of deletes) {
          if (!store.tuples.some(same(tuple)) && !ignoreMissing) {
            throw new Error("Missing delete (fake).");
          }
        }
        store.writes.push({ writes, deletes });
        store.tuples = store.tuples.filter(
          (tuple) => !deletes.some(same(tuple)),
        );
        for (const tuple of writes) {
          if (!store.tuples.some(same(tuple))) store.tuples.push(tuple);
        }
        return {};
      },
    },
  };
  return store;
}
