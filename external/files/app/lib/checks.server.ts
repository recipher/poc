import { Resource } from "sst";

import type { Checks } from "../data/checks.server";
import { queuedChecks } from "../data/queued-checks.server";

let made: Checks | undefined;

/**
 * How Files' server has what it sends checked: through the queue of scan
 * results, `FILES_SCAN_RESULTS_QUEUE_URL`. Beside the local storage there's
 * no queue, and the stand-in scanner finds each Transfer itself. Without
 * either, sending fails, as the Transfer would stay Checking for ever.
 */
export const filesChecks: Checks = {
  async schedule(...asked) {
    const queueUrl = process.env.FILES_SCAN_RESULTS_QUEUE_URL;
    if (queueUrl) {
      made ??= queuedChecks(queueUrl);
      return made.schedule(...asked);
    }
    if (!Resource.FilesStorage.endpoint) {
      throw new Error(
        "Files can't have a Transfer checked: no FILES_SCAN_RESULTS_QUEUE_URL",
      );
    }
  },
};
