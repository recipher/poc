// The Lambda handler of Files' queue of scan results (ADR 0112): GuardDuty's
// answers about this stage's bucket, which a rule on the default bus puts
// there, and the delayed checks Files puts there itself. As `files_app`. A
// message that fails goes back on the queue to be tried again. While Files, or
// the suite, is under Maintenance (ADR 0048), it hands each batch back.
// It always takes a deployed stage's times, and logs each answer, which is
// how `npm run storage:check` sees that it got here.
import {
  GuardDutyClient,
  SendObjectMalwareScanCommand,
} from "@aws-sdk/client-guardduty";
import { writerPaused } from "@poc/auth/maintenance";
import { createDb } from "@poc/db";
import { bufferedHandler } from "@poc/events/server";
import { Resource } from "sst";

import {
  scanResultDetailType,
  scanResultLine,
} from "../app/data/guardduty.server.ts";
import { queuedChecks } from "../app/data/queued-checks.server.ts";
import {
  scanResultsHandler,
  type ScanMessage,
} from "../app/data/scan-results.server.ts";
import { storedFiles } from "../app/data/stored-files.server.ts";
import { filesUserLister } from "../app/lib/fga.server.ts";
import { publisher } from "../app/lib/publisher.server.ts";
import type { DB } from "./types.ts";

/** The queue itself, which delayed checks and handed-back messages go to. */
const queueUrl = process.env.FILES_SCAN_RESULTS_QUEUE_URL;

/** The handler over this stage's links, read when the first message comes. */
function deployed() {
  if (!queueUrl) throw new Error("No FILES_SCAN_RESULTS_QUEUE_URL");
  const files = storedFiles(Resource.FilesStorage);
  const guardDuty = new GuardDutyClient({});
  return scanResultsHandler({
    db: createDb<DB>(Resource.FilesDatabase, { max: 1 }),
    files,
    lister: filesUserLister,
    checks: queuedChecks(queueUrl),
    publisher,
    async scanAgain(key) {
      await guardDuty.send(
        new SendObjectMalwareScanCommand({
          S3Object: { Bucket: files.bucket, Key: key },
        }),
      );
    },
  });
}

let handle: ((message: ScanMessage) => Promise<void>) | undefined;

export const handler = bufferedHandler(
  async (message) => {
    if (message["detail-type"] === scanResultDetailType) {
      console.info(scanResultLine(message));
    }
    await (handle ??= deployed())(message);
  },
  { paused: writerPaused("files"), queueUrl },
);
