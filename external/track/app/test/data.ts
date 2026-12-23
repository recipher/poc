// Track's data seam for tests: `createTrackData` over a test database, as
// a User FGA grants `grants`, an Administrator's unless given.
import type { Asker } from "@poc/fga";
import { administratorGrants, fakeAsker, type Grants } from "@poc/fga/testing";
import type { Kysely } from "kysely";

import type { DB } from "../../db/types.ts";
import { createTrackData } from "../data/track.server.ts";

/** The User a test's data reads and writes as. */
export const testUser = {
  id: "auth0|user",
  name: "A User",
  email: "someone@example.com",
};

/**
 * Track's data over `db`, for a User FGA grants `grants` (an
 * Administrator's by default), or for whom FGA doesn't answer, with
 * `unavailable`. `stale` is what FGA's lagging reads still grant, as
 * `fakeAsker` takes it. `asker`, if given, answers in their place.
 */
export function trackDataOf(
  db: Kysely<DB>,
  {
    grants = administratorGrants(),
    unavailable = false,
    stale,
    asker = fakeAsker(grants, { unavailable, stale }),
  }: {
    grants?: Grants;
    unavailable?: boolean;
    stale?: Grants;
    asker?: Asker;
  } = {},
) {
  return createTrackData(db, { user: testUser, asker });
}
