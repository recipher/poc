// `@poc/fga/testing`: a fake asker for tests everywhere (ADR 0036). It
// answers from a table of grants and never evaluates the model.

import { type Asker, FgaUnavailable, maxChecks } from "./asker.ts";
import { gatedApps } from "./model.ts";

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
  };

  function answerable() {
    if (fake.unavailable) {
      throw new FgaUnavailable("FGA is unavailable (fakeAsker).");
    }
  }

  return fake;
}
