// `InboxSubscriber`'s Lambda handler: tells Owners about Changes to the
// Workers and Accounts they own, and an Administrator that the Holidays
// Sync they started finished, as Notifications in Novu (ADRs 0019 to
// 0021), in-app and, on a stage that sends email, by email (ADR 0032). The
// Inbox has no database, so it receives through `@poc/events`'
// database-less handler.
import { Resource } from "sst";

import { notificationsHandler } from "./notify.ts";

export const handler = notificationsHandler({
  novu: () => Resource.Novu,
  // The Shell's URL, which infra sets on every stage with Novu: each email
  // links to the record's Shell URL.
  shellUrl: () => {
    const url = process.env.SHELL_URL;
    if (!url) throw new Error("InboxSubscriber has no SHELL_URL.");
    return url;
  },
  // Whether the stage sends email: off until infra lists it
  // (`infra/novu.ts`' `emailStages`).
  sendsEmail: () => Resource.Novu.email === true,
});
