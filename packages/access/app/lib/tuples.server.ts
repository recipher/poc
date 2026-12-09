/**
 * How Access reads and writes FGA's tuples, beside asking it (`fga.server`):
 * the one App that writes `platform:poc#administrator` (ADR 0034), and a
 * reader of what a User Owns for their Permissions tab.
 */

import {
  ClientWriteRequestOnDuplicateWrites,
  ClientWriteRequestOnMissingDeletes,
  ConsistencyPreference,
  OpenFgaClient,
} from "@openfga/sdk";
import {
  clientCredentials,
  type FgaLink,
  platform,
  userObject,
} from "@poc/fga";

/**
 * A relationship tuple: `user` is `relation` of `object`. In a Read,
 * `object` may be only a type, as `worker:`, for every object of it.
 */
export interface TupleKey {
  user: string;
  relation: string;
  object: string;
}

/**
 * What a Read asks for: the tuples matching it. Without a `user`, every
 * User's for `relation` on `object`, which must then be a whole object, as
 * `platform:poc`.
 */
export type ReadKey = Omit<TupleKey, "user"> & { user?: string };

/**
 * The part of OpenFGA's SDK client Access reads and writes through: Read,
 * a page at a time, and Write, with what to do about a duplicate write or a
 * missing delete.
 */
export interface TupleClient {
  read(
    tuple: ReadKey,
    options?: {
      consistency?: ConsistencyPreference;
      continuationToken?: string;
    },
  ): Promise<{ tuples: { key: TupleKey }[]; continuation_token?: string }>;
  write(
    body: { writes?: TupleKey[]; deletes?: TupleKey[] },
    options?: {
      conflict?: {
        onDuplicateWrites?: ClientWriteRequestOnDuplicateWrites;
        onMissingDeletes?: ClientWriteRequestOnMissingDeletes;
      };
    },
  ): Promise<unknown>;
}

/**
 * OpenFGA's SDK client for `link`, `FgaWriter` or `Fga`, pinned to its
 * store and model. It keeps the SDK's own retries unless told `maxRetry`:
 * a Lambda has time to wait out a 429, a request less so.
 */
export function fgaTupleClient(
  link: FgaLink,
  { maxRetry }: { maxRetry?: number } = {},
): TupleClient {
  const { apiUrl, storeId, modelId, credentials } = link;
  return new OpenFgaClient({
    apiUrl,
    storeId,
    authorizationModelId: modelId,
    ...(maxRetry === undefined ? {} : { retryParams: { maxRetry } }),
    credentials: clientCredentials(apiUrl, credentials),
  });
}

/** A Write's options that make it idempotent (ADR 0034). */
export const idempotent = {
  conflict: {
    onDuplicateWrites: ClientWriteRequestOnDuplicateWrites.Ignore,
    onMissingDeletes: ClientWriteRequestOnMissingDeletes.Ignore,
  },
};

/** Read's consistency wherever Access reads: a change just made shows. */
export const higher = {
  consistency: ConsistencyPreference.HigherConsistency,
};

/** The tuple that makes the User with `email` an Administrator. */
export function administrator(email: string): TupleKey {
  return {
    user: userObject(email),
    relation: "administrator",
    object: platform,
  };
}

/**
 * Every tuple matching `tuple`, read with higher consistency a page at a
 * time, following Read's continuation token to the end.
 */
export async function readAll(client: TupleClient, tuple: ReadKey) {
  const keys: TupleKey[] = [];
  let continuationToken: string | undefined;
  do {
    const page = await client.read(tuple, {
      ...higher,
      ...(continuationToken ? { continuationToken } : {}),
    });
    keys.push(...page.tuples.map(({ key }) => key));
    continuationToken = page.continuation_token || undefined;
  } while (continuationToken);
  return keys;
}
