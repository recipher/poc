import { Resource } from "sst";

import { holidaysDb } from "../lib/db.server.ts";
import { publisher } from "../lib/publisher.server.ts";
import { holidayApiSource } from "./holiday-api.ts";
import { runSync } from "./sync.server.ts";

/**
 * `HolidaysSync`, Sync's Lambda: invoked asynchronously, with retries off,
 * by the Sync page's action with a started run's `id`. It runs Sync's core
 * on HolidayAPI with our licence key, then publishes the outbox on the
 * platform's Bus: the Country-years it announced and its `Sync finished`.
 */
export async function handler({ id }: { id: string }) {
  await runSync(holidaysDb(), id, {
    source: holidayApiSource({ key: Resource.HolidayApiKey.value }),
    publisher,
  });
}
