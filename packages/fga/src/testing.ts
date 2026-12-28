// `@poc/fga/testing`: a fake asker, a fake writer and a fake tuple store for
// tests everywhere (ADRs 0034, 0036). The asker answers from a table of
// grants and never evaluates the model; the writer records the tuples it's
// given; the store holds them, for a reconcile's tests.

import {
  type AskOptions,
  type Asker,
  FgaUnavailable,
  maxChecks,
} from "./asker.ts";
import type { CachedList, ListCache, ListKey } from "./lists.ts";
import { canViewLegalEntities, gated, platform, type Tuple } from "./model.ts";
import type { TupleReader } from "./server/reconcile.ts";
import {
  FgaWriteFailed,
  type TupleChanges,
  type TupleWriter,
} from "./server/writer.ts";

/** The asking User's grants: each object's relations, e.g. `{ "app:worker": ["can_view"] }`. */
export type Grants = Record<string, readonly string[]>;

/** A fake asker. Set `unavailable` to make every question throw `FgaUnavailable`. */
export interface FakeAsker extends Asker {
  unavailable: boolean;
}

/**
 * An asker that answers from `grants`, the request's User's. `listViewable`
 * answers `"all"` with `administrator` on `platform:poc`, or else the ids of
 * the type's objects `grants` gives the relation, and `listHeld` those ids for
 * anyone. Both leave the cache alone.
 * With `unavailable`, every question throws `FgaUnavailable`, as when FGA
 * times out or throttles.
 *
 * `stale` is what FGA's lagging reads still grant, as just after an Owner
 * changed: a read (and the sidebar) answers yes from `stale` or `grants`, a
 * mutation's check, asked with `HIGHER_CONSISTENCY`, from `grants` alone, as
 * do `listViewable` and `listHeld`.
 */
export function fakeAsker(
  grants: Grants = {},
  {
    unavailable = false,
    stale = {},
  }: { unavailable?: boolean; stale?: Grants } = {},
): FakeAsker {
  const grantedIn = (table: Grants, object: string, relation: string) =>
    table[object]?.includes(relation) === true;
  const granted = (
    object: string,
    relation: string,
    { mutation = false }: AskOptions = {},
  ) =>
    grantedIn(grants, object, relation) ||
    (!mutation && grantedIn(stale, object, relation));

  const fake: FakeAsker = {
    unavailable,
    async check(object, relation, options) {
      answerable();
      return granted(object, relation, options);
    },
    async can<R extends string>(
      object: string,
      relations: readonly R[],
      options?: AskOptions,
    ) {
      if (relations.length > maxChecks) {
        throw new Error(
          `can asks at most ${maxChecks} checks at once, not ${relations.length}.`,
        );
      }
      answerable();
      return Object.fromEntries(
        relations.map((relation) => [
          relation,
          granted(object, relation, options),
        ]),
      ) as Record<R, boolean>;
    },
    async visibleApps() {
      answerable();
      return gated.filter((slug) => granted(`app:${slug}`, "can_view"));
    },
    async checkEach(questions) {
      if (questions.length > maxChecks) {
        throw new Error(
          `checkEach asks at most ${maxChecks} checks at once, not ${questions.length}.`,
        );
      }
      answerable();
      return questions.map(({ object, relation }) => granted(object, relation));
    },
    async listViewable(type, _cache, { relation = "can_view" } = {}) {
      answerable();
      if (granted(platform, "administrator")) return "all";
      return held(type, relation);
    },
    async listHeld(type, relation) {
      answerable();
      return held(type, relation);
    },
  };

  /** The ids of `type`'s objects `grants` gives `relation` on. */
  function held(type: string, relation: string) {
    const prefix = `${type}:`;
    return Object.keys(grants)
      .filter(
        (object) =>
          object.startsWith(prefix) &&
          granted(object, relation, { mutation: true }),
      )
      .map((object) => object.slice(prefix.length));
  }

  function answerable() {
    if (fake.unavailable) {
      throw new FgaUnavailable("FGA is unavailable (fakeAsker).");
    }
  }

  return fake;
}

/**
 * A fake writer. `written` and `deleted` are every tuple it was given, in
 * order, repeats included. Set `failing` to make every write throw
 * `FgaWriteFailed`, recording nothing.
 */
export interface FakeWriter extends TupleWriter {
  written: Tuple[];
  deleted: Tuple[];
  failing: boolean;
  /** Forgets what it has recorded. */
  clear(): void;
}

/** A writer that records the tuples written and deleted, for a drain's tests. */
export function fakeWriter({
  failing = false,
}: { failing?: boolean } = {}): FakeWriter {
  const fake: FakeWriter = {
    written: [],
    deleted: [],
    failing,
    async write({ writes, deletes }: TupleChanges) {
      if (fake.failing) throw new FgaWriteFailed("failing (fakeWriter)");
      fake.written.push(...writes);
      fake.deleted.push(...deletes);
    },
    clear() {
      fake.written = [];
      fake.deleted = [];
    },
  };
  return fake;
}

/**
 * A fake store of tuples, as FGA would hold them: `tuples` is what's there
 * now, `changed` how many tuples its writes have added or removed (a write
 * that's there already and a delete that isn't change nothing).
 */
export interface FakeTupleStore extends TupleWriter, TupleReader {
  tuples: Tuple[];
  changed: number;
}

/** A store holding `tuples`, for a reconcile's tests. */
export function fakeTupleStore(tuples: Tuple[] = []): FakeTupleStore {
  const fake: FakeTupleStore = {
    tuples: [...tuples],
    changed: 0,
    async write({ writes, deletes }: TupleChanges) {
      for (const tuple of writes) {
        if (fake.tuples.some((each) => same(each, tuple))) continue;
        fake.tuples.push(tuple);
        fake.changed += 1;
      }
      for (const tuple of deletes) {
        const left = fake.tuples.filter((each) => !same(each, tuple));
        fake.changed += fake.tuples.length - left.length;
        fake.tuples = left;
      }
    },
    async read({ object, relation }) {
      return fake.tuples.filter(
        (tuple) => tuple.object === object && tuple.relation === relation,
      );
    },
  };
  return fake;
}

/** A list cache in memory. `rows` is what it holds, one per key. */
export interface MemoryListCache extends ListCache {
  rows: (ListKey & CachedList)[];
}

/** A list cache in memory, for the asker's tests. */
export function memoryListCache(): MemoryListCache {
  const same = (row: ListKey, key: ListKey) =>
    row.email === key.email &&
    row.relation === key.relation &&
    row.type === key.type;
  const cache: MemoryListCache = {
    rows: [],
    async get(key) {
      const row = cache.rows.find((each) => same(each, key));
      return row && { ids: [...row.ids], fetchedAt: row.fetchedAt };
    },
    async put(key, { ids, fetchedAt }) {
      cache.rows = [
        ...cache.rows.filter((each) => !same(each, key)),
        { ...key, ids: [...ids], fetchedAt },
      ];
    },
    async clear(emails) {
      for (const row of cache.rows) {
        if (emails.includes(row.email)) row.fetchedAt = new Date(0);
      }
    },
  };
  return cache;
}

const same = (a: Tuple, b: Tuple) =>
  a.user === b.user && a.relation === b.relation && a.object === b.object;

/**
 * Every relation the model gives an Administrator on each kind of record, by
 * type: all but `account_approver` on a Worker, which they hold only as an
 * Account Owner or Workforce manager, and `can_exchange_files` on any, which
 * they hold only as one of its own people (ADRs 0109, 0111).
 */
export const recordRelations = {
  worker: [
    "can_view",
    "can_edit",
    "can_change_email",
    "can_change_account",
    "can_archive",
    "can_manage_time",
    "can_decide_time",
  ],
  account: [
    "can_view",
    "can_edit",
    "can_archive",
    "can_change_owner",
    "can_add_worker",
    "can_view_workers",
    "can_manage_members",
    canViewLegalEntities,
  ],
  operations_team: ["can_view", "can_recall_files"],
  payroll_provider: ["can_view", canViewLegalEntities],
} as const satisfies Record<string, readonly string[]>;

/**
 * An Administrator's grants, as the model gives them: `administrator` on
 * the platform (so lists are unfiltered), their `recordRelations` on every
 * record, added ones included, and viewing, creating and using the Tools in
 * every App.
 */
export function administratorGrants(): Grants {
  const types = Object.keys(
    recordRelations,
  ) as (keyof typeof recordRelations)[];
  return new Proxy<Grants>(
    { [platform]: ["administrator"] },
    {
      get: (grants, object) => {
        if (typeof object !== "string") return undefined;
        if (object.startsWith("app:")) {
          return ["can_view", "can_create", "can_use_tools"];
        }
        const type = types.find((each) => object.startsWith(`${each}:`));
        return type ? recordRelations[type] : grants[object];
      },
    },
  );
}
