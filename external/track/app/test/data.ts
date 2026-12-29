import type { Asker } from "@poc/fga";
import { administratorGrants, fakeAsker, type Grants } from "@poc/fga/testing";
import type { TrackEvent } from "@poc/events";
import { memoryPublisher, type Publisher } from "@poc/events/server";
import type { Kysely } from "kysely";

import type { DB } from "../../db/types.ts";
import { createTrackData } from "../data/track.server.ts";

export const testUser = {
  id: "auth0|user",
  name: "A User",
  email: "someone@example.com",
};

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
