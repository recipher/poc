import type { EntitiesEvent } from "@poc/events";
import { memoryPublisher, type ReceivedEvent } from "@poc/events/server";
import { fakeWriter } from "@poc/fga/testing";
import type { Kysely } from "kysely";

import type { DB } from "../../db/types.ts";
import { receive as receiveWith } from "../data/receive.server.ts";

/**
 * `receive`, for an Event that changes no member: what it would publish and
 * write goes nowhere, and no domain is ours.
 */
export function receive(db: Kysely<DB>, event: ReceivedEvent) {
  return receiveWith(db, event, {
    publisher: memoryPublisher<EntitiesEvent>(),
    writer: fakeWriter(),
    ownDomains: [],
  });
}
