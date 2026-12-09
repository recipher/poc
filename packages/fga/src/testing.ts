// `@poc/fga/testing`: a fake asker, a fake writer and a fake tuple store for
// tests everywhere (ADRs 0034, 0036). The asker answers from a table of
// grants and never evaluates the model; the writer records the tuples it's
// given; the store holds them, for a reconcile's tests.

import { type Asker, FgaUnavailable, maxChecks } from "./asker.ts";
import { gatedApps, type Tuple } from "./model.ts";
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
 * An asker that answers from `grants`, the request's User's, whatever the
 * consistency asked for. With `unavailable`, every question throws
 * `FgaUnavailable`, as when FGA times out or throttles.
 */
export function fakeAsker(
  grants: Grants = {},
  { unavailable = false }: { unavailable?: boolean } = {},
): FakeAsker {
  const granted = (object: string, relation: string) =>
    grants[object]?.includes(relation) === true;

  const fake: FakeAsker = {
    unavailable,
    async check(object: string, relation: string) {
      answerable();
      return granted(object, relation);
    },
    async can<R extends string>(object: string, relations: readonly R[]) {
      if (relations.length > maxChecks) {
        throw new Error(
          `can asks at most ${maxChecks} checks at once, not ${relations.length}.`,
        );
      }
      answerable();
      return Object.fromEntries(
        relations.map((relation) => [relation, granted(object, relation)]),
      ) as Record<R, boolean>;
    },
    async visibleApps() {
      answerable();
      return gatedApps.filter((app) => granted(`app:${app}`, "can_view"));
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
  };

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

const same = (a: Tuple, b: Tuple) =>
  a.user === b.user && a.relation === b.relation && a.object === b.object;
