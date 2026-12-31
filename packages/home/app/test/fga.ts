import { type Asker, type CheckClient, fgaAsker } from "@poc/fga";
import type { Grants } from "@poc/fga/testing";

type Asked = "batchCheck" | "worker" | "account" | "covered_by_hr";

export interface TestFga {
  asker: () => Asker;
  calls: string[];
  silent: Set<Asked>;
}

/**
 * FGA answering `email`'s asker from `grants`, except what's `silent`. Unlike
 * `fakeAsker`, the asker is the real one, so its list cache, its memory of a
 * request and its `FgaUnavailable` are too.
 */
export function testFga(
  email: string,
  grants: Grants,
  silent: readonly Asked[] = [],
): TestFga {
  const fga: TestFga = {
    asker: () => fgaAsker({ client, email, log: () => {} }),
    calls: [],
    silent: new Set(silent),
  };
  const answerable = (asked: Asked) => {
    // Its status keeps the asker from asking again, so each call shows once.
    if (fga.silent.has(asked))
      throw Object.assign(new Error("silent"), { statusCode: 429 });
  };
  const holds = (object: string, relation: string) =>
    grants[object]?.includes(relation) === true;
  const client: CheckClient = {
    async check({ object, relation }) {
      fga.calls.push(`check ${relation} ${object}`);
      return { allowed: holds(object, relation) };
    },
    async batchCheck({ checks }) {
      fga.calls.push(
        `batchCheck ${checks.map((each) => `${each.object}#${each.relation}`).join(", ")}`,
      );
      answerable("batchCheck");
      return {
        result: checks.map(({ object, relation, correlationId }) => ({
          correlationId,
          allowed: holds(object, relation),
        })),
      };
    },
    async listObjects({ relation, type }) {
      fga.calls.push(`list ${relation} ${type}`);
      answerable(type as Asked);
      answerable(relation as Asked);
      return {
        objects: Object.keys(grants).filter(
          (object) => object.startsWith(`${type}:`) && holds(object, relation),
        ),
      };
    },
  };
  return fga;
}

export const ownerOf = (...ids: string[]): Grants => ({
  "app:account": ["member"],
  ...accountGrants(ids, [
    "can_view",
    "can_view_workers",
    "can_view_legal_entities",
  ]),
});

export const workforceManagerOf = (...ids: string[]): Grants => ({
  "app:account": ["account_member"],
  "app:worker": ["workforce_manager"],
  ...accountGrants(ids, ["can_view", "can_view_workers"]),
});

export const hrManagerOf = (...ids: string[]): Grants => ({
  "app:account": ["account_member"],
  "app:worker": ["hr_manager"],
  ...accountGrants(ids, ["can_view", "can_view_workers"]),
});

export const payrollManagerOf = (...ids: string[]): Grants => ({
  "app:account": ["account_member"],
  "app:entities": ["payroll_manager"],
  ...accountGrants(ids, ["can_view", "can_view_legal_entities"]),
});

export const accountTeamMemberOf = (...ids: string[]): Grants => ({
  "app:account": ["account_team_member"],
  "app:entities": ["account_team_member"],
  ...accountGrants(ids, [
    "can_view",
    "can_edit",
    "can_manage_members",
    "can_view_legal_entities",
  ]),
});

export const plainMemberOf = (...ids: string[]): Grants => ({
  "app:account": ["account_member"],
  ...accountGrants(ids, ["can_view"]),
});

export const workerIs = (id: string): Grants => ({
  [`worker:${id}`]: ["owner"],
});

/** A member of HR teams that cover the Workers `ids`: none, and they cover nobody. */
export const hrTeamMemberOf = (...ids: string[]): Grants => ({
  "app:worker": ["hr_team_member"],
  ...Object.fromEntries(ids.map((id) => [`worker:${id}`, ["covered_by_hr"]])),
});

const accountGrants = (ids: string[], relations: string[]): Grants =>
  Object.fromEntries(ids.map((id) => [`account:${id}`, relations]));

export function allOf(...each: Grants[]): Grants {
  const all: Record<string, string[]> = {};
  for (const [object, relations] of each.flatMap(
    Object.entries<readonly string[]>,
  )) {
    all[object] = [...new Set([...(all[object] ?? []), ...relations])];
  }
  return all;
}
