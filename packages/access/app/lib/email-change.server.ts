/**
 * How Access keeps an Administrator an Administrator when their email
 * changes (ADRs 0031, 0034): FGA knows a User by their email (ADR 0033), so
 * on Settings' `Email changed`, Access, the one App that writes
 * `platform:poc#administrator`, moves the tuple from the old email to the
 * new one, as its writer (`FgaWriter`).
 */

import {
  ClientWriteRequestOnDuplicateWrites,
  ClientWriteRequestOnMissingDeletes,
  ConsistencyPreference,
  OpenFgaClient,
} from "@openfga/sdk";
import type { EmailChangedDetail } from "@poc/events";
import {
  clientCredentials,
  type FgaLink,
  platform,
  userObject,
} from "@poc/fga";

/** A relationship tuple: `user` is `relation` of `object`. */
export interface TupleKey {
  user: string;
  relation: string;
  object: string;
}

/**
 * The part of OpenFGA's SDK client Access writes through: Read, for one
 * tuple, and Write, with what to do about a duplicate write or a missing
 * delete.
 */
export interface TupleClient {
  read(
    tuple: TupleKey,
    options?: { consistency?: ConsistencyPreference },
  ): Promise<{ tuples: { key: TupleKey }[] }>;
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
 * OpenFGA's SDK client for the `FgaWriter` link, pinned to its store and
 * model. It keeps the SDK's own retries, unlike the asker's: a Lambda has
 * time to wait out a 429.
 */
export function fgaTupleClient(link: FgaLink): TupleClient {
  const { apiUrl, storeId, modelId, credentials } = link;
  return new OpenFgaClient({
    apiUrl,
    storeId,
    authorizationModelId: modelId,
    credentials: clientCredentials(apiUrl, credentials),
  });
}

/** The tuple that makes the User with `email` an Administrator. */
function administrator(email: string): TupleKey {
  return {
    user: userObject(email),
    relation: "administrator",
    object: platform,
  };
}

/**
 * Moves `platform:poc#administrator` from `from` to `to`, if `from` is an
 * Administrator: one Write that adds the new and deletes the old, ignoring
 * a duplicate or a missing tuple. An email that isn't an Administrator's,
 * including one already moved, as when the Event is replayed, is left
 * alone. Asked at higher consistency, so a move just made is seen. What FGA
 * refuses throws, so the Event is retried.
 */
export async function moveAdministrator(
  client: TupleClient,
  { from, to }: Pick<EmailChangedDetail, "from" | "to">,
) {
  const old = administrator(from);
  const replacement = administrator(to);
  if (old.user === replacement.user) return;
  const { tuples } = await client.read(old, {
    consistency: ConsistencyPreference.HigherConsistency,
  });
  if (tuples.length === 0) return;
  await client.write(
    { writes: [replacement], deletes: [old] },
    {
      conflict: {
        onDuplicateWrites: ClientWriteRequestOnDuplicateWrites.Ignore,
        onMissingDeletes: ClientWriteRequestOnMissingDeletes.Ignore,
      },
    },
  );
}
