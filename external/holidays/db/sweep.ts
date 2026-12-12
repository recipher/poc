// `HolidaysOutboxSweep`'s Lambda handler, as `holidays_app`: publishes
// whatever Events Holidays' drains left in its outbox to the platform's Bus
// (ADR 0044). While Holidays, or the suite, is under Maintenance (ADR 0048),
// it skips its run, and the outbox keeps its rows until Holidays reopens.
import { writerPaused } from "@poc/auth/maintenance";
import { sweepHandler } from "@poc/events/server";
import { Resource } from "sst";

import type { HolidaysOutboxEvent } from "../app/data/country-years.server.ts";
import { publisher } from "../app/lib/publisher.server.ts";

export const handler = sweepHandler<HolidaysOutboxEvent>({
  connection: () => Resource.HolidaysDatabase,
  publisher,
  // Made once per container, so it keeps the switch's 30 s cache.
  paused: writerPaused("holidays"),
});
