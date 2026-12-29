import { fakeAsker } from "@poc/fga/testing";

import type {
  ReadFilter,
  Tuple,
  TupleClients,
  TupleReadClient,
  TupleWriteClient,
} from "@poc/fga";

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

export interface FgaRead {
  tuple: ReadFilter;
  consistency?: string;
}

export interface FgaWrite {
  writes: Tuple[];
  deletes: Tuple[];
}

const same = (a: Tuple) => (b: Tuple) =>
  a.user === b.user && a.relation === b.relation && a.object === b.object;

export interface FakeFgaStore {
  tuples: Tuple[];
  reads: FgaRead[];
  writes: FgaWrite[];
  refuse: boolean;
  client: TupleReadClient & TupleWriteClient;
  clients: TupleClients;
}

const matches = (asked: ReadFilter) => (key: Tuple) =>
  (asked.user === undefined || key.user === asked.user) &&
  key.relation === asked.relation &&
  (asked.object.endsWith(":")
    ? key.object.startsWith(asked.object)
    : key.object === asked.object);

/** How many tuples a Read gives at once, as OpenFGA's default page. */
export const readPageSize = 50;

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
