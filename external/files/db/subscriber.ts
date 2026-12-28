// `FilesSubscriber`'s Lambda handler (`infra/subscriber.ts`): applies
// Worker's, Account's, Entities' and Settings' Events, which the platform's
// Bus puts on `FilesEvents`, to Files' Copies and people, as `files_app`
// (ADR 0043). A detail-type it doesn't know is logged and acknowledged; a
// record that fails goes back on the queue to be retried, then lands in
// `FilesFailedEvents`. While Files, or the suite, is under Maintenance (ADR
// 0048), it hands each batch back, putting a copy of each record on its
// queue, 15 minutes off.
import { writerPaused } from "@poc/auth/maintenance";
import { subscriberHandler } from "@poc/events/server";
import { Resource } from "sst";

import { receive } from "../app/data/receive.server.ts";
import type { DB } from "./types.ts";

export const handler = subscriberHandler<DB>({
  paused: writerPaused("files"),
  connection: () => Resource.FilesDatabase,
  receive,
});
