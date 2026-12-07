import { accountSource, workerSource } from "@poc/events";

import { bus } from "./bus";
import { novuLinks } from "./novu";
import { declareBusSubscriber } from "./subscriber";

const novu = novuLinks();

/**
 * `InboxSubscriber` (ADRs 0019 to 0021): tells each Worker's and Account's
 * Owners about Changes to it, as Notifications in Novu, from Worker's and
 * Account's Events, with failures kept in `InboxFailedEvents` after
 * Lambda's 2 retries. Only on stages with the `Novu` link. One at a time,
 * so every stage sharing a Novu environment stays far below its 60
 * triggers a second, even when a reseed announces dozens of Changes.
 */
if (novu.length > 0) {
  declareBusSubscriber("Inbox", {
    bus,
    sources: [workerSource, accountSource],
    handler: "packages/inbox/subscriber/handler.handler",
    link: novu,
    timeout: "30 seconds",
    concurrency: { reserved: 1 },
  });
}
