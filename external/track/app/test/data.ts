// Track's data seam for tests: `createTrackData` over a test database, as
// a User FGA grants `grants`, an Administrator's unless given.
import type { Asker } from "@poc/fga";
import { administratorGrants, fakeAsker, type Grants } from "@poc/fga/testing";
import type { TrackEvent } from "@poc/events";
import { memoryPublisher, type Publisher } from "@poc/events/server";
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
 * `fakeAsker` takes it. `asker`, if given, answers in their place. Its
 * writes' Events go to `publisher`, a `memoryPublisher` unless given.
 */
export function trackDataOf(
  db: Kysely<DB>,
  {
    grants = administratorGrants(),
    unavailable = false,
    stale,
    asker = fakeAsker(grants, { unavailable, stale }),
    publisher = memoryPublisher<TrackEvent>(),
  }: {
    grants?: Grants;
    unavailable?: boolean;
    stale?: Grants;
    asker?: Asker;
    publisher?: Publisher<TrackEvent>;
  } = {},
) {
  return createTrackData(db, { user: testUser, asker, publisher });
}
