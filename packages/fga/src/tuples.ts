// Reading and writing tuples directly, beside asking FGA: for Access, which
// alone writes `platform:poc#administrator` and Reads what a User holds
// (ADRs 0033, 0034). The drains write through `@poc/fga/server`'s
// `TupleWriter` instead.

import {
  ClientWriteRequestOnDuplicateWrites,
  ClientWriteRequestOnMissingDeletes,
  ConsistencyPreference,
} from "@openfga/sdk";

import type { Tuple } from "./model.ts";

/**
 * What a Read asks for: the tuples matching it. `object` may be only a
 * type, as `worker:`, for every object of it; without a `user`, every
 * User's for `relation` on `object`, which must then be a whole object, as
 * `platform:poc`.
 */
export type ReadFilter = Omit<Tuple, "user"> & { user?: string };

export interface ReadPage {
  tuples: { key: Tuple }[];
  continuation_token?: string;
}

export interface TupleReadClient {
  read(
    filter: ReadFilter,
    options?: {
      consistency?: ConsistencyPreference;
      continuationToken?: string;
    },
  ): Promise<ReadPage>;
}

export interface TupleWriteClient {
  write(
    body: { writes?: Tuple[]; deletes?: Tuple[] },
    options?: {
      conflict?: {
        onDuplicateWrites?: ClientWriteRequestOnDuplicateWrites;
        onMissingDeletes?: ClientWriteRequestOnMissingDeletes;
      };
    },
  ): Promise<unknown>;
}

export interface TupleClients {
  reader: TupleReadClient;
  writer: TupleWriteClient;
}

export const ignoreConflicts = {
  conflict: {
    onDuplicateWrites: ClientWriteRequestOnDuplicateWrites.Ignore,
    onMissingDeletes: ClientWriteRequestOnMissingDeletes.Ignore,
  },
};

export const higherConsistency = {
  consistency: ConsistencyPreference.HigherConsistency,
};

export async function allPages<T>(
  page: (
    continuationToken: string | undefined,
  ) => Promise<{ items: T[]; continuationToken?: string }>,
): Promise<T[]> {
  const all: T[] = [];
  let token: string | undefined;
  do {
    const { items, continuationToken } = await page(token);
    all.push(...items);
    token = continuationToken || undefined;
  } while (token);
  return all;
}

export function readEveryTuple(
  reader: TupleReadClient,
  filter: ReadFilter,
): Promise<Tuple[]> {
  return allPages(async (continuationToken) => {
    const page = await reader.read(filter, {
      ...higherConsistency,
      ...(continuationToken ? { continuationToken } : {}),
    });
    return {
      items: page.tuples.map(({ key: { user, relation, object } }) => ({
        user,
        relation,
        object,
      })),
      continuationToken: page.continuation_token,
    };
  });
}
