// The tuple writer the Apps' drains write through (ADR 0034): writes and
// deletes, ignoring a write that's there already and a delete that isn't.

import {
  ClientWriteRequestOnDuplicateWrites,
  ClientWriteRequestOnMissingDeletes,
} from "@openfga/sdk";

import { fgaWriteClient, type FgaWriterLink } from "../client.ts";
import type { Tuple } from "../model.ts";

/** Tuples to write and to delete, in one go. */
export interface TupleChanges {
  writes: Tuple[];
  deletes: Tuple[];
}

/** Writes tuples to FGA, as an App's `writer` client. */
export interface TupleWriter {
  /**
   * Writes `writes` and deletes `deletes`, ignoring a write that's there
   * already and a delete that isn't. Throws `FgaWriteFailed` if FGA doesn't
   * take them all; some may have been written.
   */
  write(changes: TupleChanges): Promise<void>;
}

/** The one call the writer makes of OpenFGA's SDK client: the seam its tests script. */
export interface WriteClient {
  write(
    body: TupleChanges,
    options: {
      conflict: {
        onDuplicateWrites: ClientWriteRequestOnDuplicateWrites;
        onMissingDeletes: ClientWriteRequestOnMissingDeletes;
      };
    },
  ): Promise<unknown>;
}

/**
 * FGA didn't take a write: it failed, was throttled, or took longer than
 * `writeTimeoutMs`. Carries no SDK error, which would hold the tuples, and
 * so emails.
 */
export class FgaWriteFailed extends Error {
  constructor(reason: string) {
    super(`FGA didn't take the tuples: ${reason}.`);
    this.name = "FgaWriteFailed";
  }
}

/** How long one request may take before the write gives up. */
export const writeTimeoutMs = 2000;

/**
 * Tuples a request: under Auth0 FGA's limit of 100, as the stores' own
 * writes go (`src/local/stores.ts`).
 */
const perRequest = 40;

const key = ({ user, relation, object }: Tuple) =>
  `${object}#${relation}@${user}`;

/** `tuples` without repeats, which OpenFGA refuses in one request. */
function distinct(tuples: Tuple[]): Tuple[] {
  return [...new Map(tuples.map((tuple) => [key(tuple), tuple])).values()];
}

/**
 * A `TupleWriter` through `client`: each tuple once, 40 to a request, writes
 * first, each request given `writeTimeoutMs` and no retry (a drain that
 * fails leaves its outbox rows for the next).
 */
export function tupleWriter(client: WriteClient): TupleWriter {
  return {
    async write({ writes, deletes }) {
      const all = [
        ...distinct(writes).map((tuple) => ({ tuple, write: true })),
        ...distinct(deletes).map((tuple) => ({ tuple, write: false })),
      ];
      for (let start = 0; start < all.length; start += perRequest) {
        const chunk = all.slice(start, start + perRequest);
        await withTimeout(() =>
          client.write(
            {
              writes: chunk.filter((c) => c.write).map((c) => c.tuple),
              deletes: chunk.filter((c) => !c.write).map((c) => c.tuple),
            },
            {
              conflict: {
                onDuplicateWrites: ClientWriteRequestOnDuplicateWrites.Ignore,
                onMissingDeletes: ClientWriteRequestOnMissingDeletes.Ignore,
              },
            },
          ),
        );
      }
    },
  };
}

/**
 * The writer for the `FgaWriter` link `link` gives, read on the first
 * write, not when it's made, so a process without the link still starts:
 * `fgaWriter(() => fgaWriterLink(Resource))`. Its client (`fgaWriteClient`)
 * is pinned to the link's store and model, with the SDK's own retries off.
 *
 * On a stage without the link, one with no FGA, every write is a quiet
 * no-op that succeeds, so drains empty their outbox rather than failing
 * and logging on every save and sweep. If the stage gets FGA later, the
 * reconcile (`reconcileTuples`) writes every record's tuples.
 */
export function fgaWriter(link: () => FgaWriterLink | undefined): TupleWriter {
  let writer: TupleWriter | undefined;
  return {
    async write(changes) {
      if (!writer) {
        const linked = link();
        writer = linked ? tupleWriter(fgaWriteClient(linked)) : unlinked;
      }
      return writer.write(changes);
    },
  };
}

/** The writer of a stage without FGA: it writes nothing, and succeeds. */
const unlinked: TupleWriter = { write: async () => {} };

/** `request`, as an `FgaWriteFailed` if it fails or takes too long. */
async function withTimeout(request: () => Promise<unknown>): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new FgaWriteFailed(`timed out after ${writeTimeoutMs} ms`)),
      writeTimeoutMs,
    );
  });
  try {
    await Promise.race([request(), timeout]);
  } catch (error) {
    if (error instanceof FgaWriteFailed) throw error;
    const status = (error as { statusCode?: unknown } | null)?.statusCode;
    const name = error instanceof Error ? error.name : "error";
    throw new FgaWriteFailed(
      typeof status === "number" ? `${name} (${status})` : name,
    );
  } finally {
    clearTimeout(timer);
  }
}
