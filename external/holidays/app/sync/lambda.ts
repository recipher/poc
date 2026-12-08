import { eventBridgePublisher } from "@poc/events/server";
import { Resource } from "sst";

import { holidaysDb } from "../lib/db.server.ts";
import { holidayApiSource } from "./holiday-api.ts";
import { runSync } from "./sync.server.ts";

/** Announces on the platform's Bus, linked to this Lambda alone (ADR 0028). */
const publisher = eventBridgePublisher(() => Resource.Bus.name);

/**
 * `HolidaysSync`, Sync's Lambda: invoked asynchronously, with retries off,
 * by the Sync page's action with a started run's `id`. It runs Sync's core
 * on HolidayAPI with our licence key, then announces `Sync finished` on the
 * platform's Bus.
 */
export async function handler({ id }: { id: string }) {
  await runSync(holidaysDb(), id, {
    source: holidayApiSource({ key: Resource.HolidayApiKey.value }),
    announce: (event) => publisher.publish([event]),
  });
}
