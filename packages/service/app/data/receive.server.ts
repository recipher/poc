import type { BusEvent } from "@poc/events";
import type { Kysely } from "kysely";

import type { DB } from "../../db/types.ts";

/**
 * Applies an Event from the Bus to Service's database, as `service_app`.
 * Service's rule names only the Shell's `source` (ADR 0037), and it keeps
 * nothing of any Event yet: Page views come with their table.
 */
export async function receive(db: Kysely<DB>, event: BusEvent): Promise<void> {
  console.warn(
    `Acknowledged "${event.detailType}" from ${event.source}: Service keeps nothing of it`,
  );
}
