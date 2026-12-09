// Stands in for `app/lib/fga.server.ts`, Access's FGA, in route handlers'
// tests: `vi.mock(".../lib/fga.server", () => fgaFor(["alice@example.com"]))`,
// and for FGA's store behind Access's writer, in the Subscriber's tests.

import { fakeAsker } from "@poc/fga/testing";

import type {
  ReadFilter,
  Tuple,
  TupleClients,
  TupleReadClient,
  TupleWriteClient,
} from "@poc/fga";

/**
 * Access's FGA, where only `administrators` (their emails) may view Access,
 * as FGA's Administrators can, and `managers` may manage Administrators
 * (`can_manage_administrators` on `platform:poc`): every Administrator,
 * unless given, as the model says.
 */
export function fgaFor(
  administrators: readonly string[],
  { managers = administrators }: { managers?: readonly string[] } = {},
) {
  return {
    fga: {
      asker: (email: string) =>
        fakeAsker({
          ...(administrators.includes(email)
            ? { "app:access": ["can_view"] }
            : {}),
          ...(managers.includes(email)
            ? { "platform:poc": ["can_manage_administrators"] }
            : {}),
        }),
    },
  };
}

/** A Read asked of the fake store: its tuple and consistency. */
export interface FgaRead {
  tuple: ReadFilter;
  consistency?: string;
}

/** A Write asked of the fake store: what it wrote and deleted. */
export interface FgaWrite {
  writes: Tuple[];
  deletes: Tuple[];
}

const same = (a: Tuple) => (b: Tuple) =>
  a.user === b.user && a.relation === b.relation && a.object === b.object;

/** A fake FGA store: what it holds, what it was asked, and its client. */
export interface FakeFgaStore {
  tuples: Tuple[];
  reads: FgaRead[];
  writes: FgaWrite[];
  refuse: boolean;
  client: TupleReadClient & TupleWriteClient;
  /** The client as both the reader and the writer, as `tuples()` gives them. */
  clients: TupleClients;
}

/**
 * Whether `key` matches a Read for `asked`, whose object may be only a
 * type, as `worker:`, for every object of it, and whose user may be left
 * out, for every User's.
 */
const matches = (asked: ReadFilter) => (key: Tuple) =>
  (asked.user === undefined || key.user === asked.user) &&
  key.relation === asked.relation &&
  (asked.object.endsWith(":")
    ? key.object.startsWith(asked.object)
    : key.object === asked.object);

/** How many tuples a Read gives at once, as OpenFGA's default page. */
export const readPageSize = 50;

/**
 * A fake FGA store holding `tuples`, behind a client that both Reads and
 * writes, as OpenFGA's: a Read finds the tuple asked for, or every tuple of a type
 * (`worker:`), `readPageSize` at a time with a continuation token, and a
 * Write is atomic, refusing a duplicate write or a missing delete unless
 * told to ignore it. Set `refuse` to make every Read and Write fail, as when
 * FGA is down.
 */
export function fakeFgaStore(tuples: Tuple[] = []): FakeFgaStore {
  const store: FakeFgaStore = {
    tuples: [...tuples],
    reads: [],
    writes: [],
    refuse: false,
    client: {
      async read(tuple, options) {
        store.reads.push({ tuple, consistency: options?.consistency });
        if (store.refuse) throw new Error("FGA refused the read (fake).");
        const found = store.tuples.filter(matches(tuple));
        const start = Number(options?.continuationToken ?? 0);
        const end = start + readPageSize;
        return {
          tuples: found.slice(start, end).map((key) => ({ key })),
          continuation_token: end < found.length ? String(end) : "",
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
    get clients() {
      return { reader: store.client, writer: store.client };
    },
  };
  return store;
}
