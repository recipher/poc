// `FilesOutboxSweep`'s Lambda handler, as `files_app`: publishes whatever
// Events are left in Files' outbox to the platform's Bus (ADR 0044).
// While Files, or the suite, is under Maintenance (ADR 0048), it skips its
// run, and the outbox keeps its rows until Files reopens.
import { writerPaused } from "@poc/auth/maintenance";
import type { FilesEvent } from "@poc/events";
import { sweepHandler } from "@poc/events/server";
import { Resource } from "sst";

import { publisher } from "../app/lib/publisher.server.ts";

export const handler = sweepHandler<FilesEvent>({
  connection: () => Resource.FilesDatabase,
  publisher,
  // Made once per container, so it keeps the switch's 30 s cache.
  paused: writerPaused("files"),
});
