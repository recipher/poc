// `@poc/fga/server`: the tuple writer, the tuple outbox's drain and the
// hand-run reconcile, for the Apps that write their records' tuples (ADR
// 0034), and the list cache in an App's database (ADR 0035). Server-only.

export {
  drainTupleOutbox,
  drainTuplesAfterWrite,
  tupleSweepHandler,
  type DrainOptions,
  type TupleOutboxTable,
  type TupleSource,
  type TupleSweepOptions,
} from "./outbox.ts";
export {
  createListCacheTable,
  dropListCacheTable,
  listCache,
  listCacheTable,
  type ListCacheTable,
} from "./list-cache.ts";
export {
  reconcileTuples,
  type Reconciled,
  type TupleReader,
  type TupleStore,
} from "./reconcile.ts";
export {
  FgaWriteFailed,
  fgaWriter,
  tupleWriter,
  writeTimeoutMs,
  type TupleChanges,
  type TupleWriter,
  type WriteClient,
} from "./writer.ts";
export type { Tuple } from "../model.ts";
