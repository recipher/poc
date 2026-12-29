// Who holds a relation (ADR 0072): FGA's ListUsers, for a server that acts
// on no request's behalf, such as `InboxSubscriber` finding whom to tell.
// Server-only.

import { ConsistencyPreference } from "@openfga/sdk";

import { FgaUnavailable, NoAnswer, withRetry } from "./asker.ts";

export interface ListUsersClient {
  listUsers(
    body: {
      object: { type: string; id: string };
      relation: string;
      user_filters: { type: string }[];
    },
    options?: { consistency?: ConsistencyPreference },
  ): Promise<{
    users: {
      object?: { type: string; id: string };
      wildcard?: unknown;
      userset?: unknown;
    }[];
  }>;
}

export interface UserLister {
  /**
   * The emails of the Users holding `relation` on `object` (`type:id`),
   * each once, asked with `HIGHER_CONSISTENCY`, so a tuple just written
   * counts. Throws {@link FgaUnavailable}, logged without any email, when
   * FGA doesn't answer within 2 s and one retry, or throttles.
   */
  usersOf(object: string, relation: string): Promise<string[]>;
}

export function fgaUserLister({
  client,
  log = console.error,
}: {
  client: ListUsersClient;
  log?: (message: string) => void;
}): UserLister {
  return {
    async usersOf(object, relation) {
      const [type, id] = object.split(":");
      if (!type || !id) {
        throw new Error(`FGA's object must be type:id, not "${object}".`);
      }
      try {
        const { users } = await withRetry(() =>
          client.listUsers(
            {
              object: { type, id },
              relation,
              user_filters: [{ type: "user" }],
            },
            { consistency: ConsistencyPreference.HigherConsistency },
          ),
        );
        const emails = users.flatMap(({ object }) =>
          object?.type === "user" ? [object.id] : [],
        );
        return [...new Set(emails)];
      } catch (error) {
        if (!(error instanceof NoAnswer)) throw error;
        const message = `FGA didn't answer listUsers (${error.message}): ${relation} on ${object}`;
        log(message);
        throw new FgaUnavailable(message);
      }
    },
  };
}

export function unavailableUserLister(
  log: (message: string) => void = console.error,
): UserLister {
  return {
    usersOf: () => {
      log("FGA listUsers: no link, so FGA is unavailable.");
      return Promise.reject(new FgaUnavailable("FGA isn't configured."));
    },
  };
}
