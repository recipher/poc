// `SettingsOutboxSweep`'s Lambda handler: publishes whatever Events
// Settings' writes left in its outbox, as `settings_app`, to the stage's Bus.
// While Settings, or the suite, is under Maintenance (ADR 0048), it skips
// its runs.
import { writerPaused } from "@poc/auth/maintenance";
import { sweepHandler } from "@poc/events/server";
import { Resource } from "sst";

import { settingsPublisher } from "../app/lib/publisher.server.ts";

export const handler = sweepHandler({
  connection: () => Resource.SettingsDatabase,
  publisher: settingsPublisher,
  paused: writerPaused("settings"),
});
