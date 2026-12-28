// `InboxSubscriber`'s Lambda handler: tells Owners about Changes to the
// Workers and Accounts they own, an Administrator that the Holidays Sync
// they started finished, Approvers and Workers about Time off, both
// sides of a Transfer about it, and people given access by Entities, as Notifications in Novu (ADRs 0019 to 0021,
// 0072, 0116), in-app and, on a stage
// that sends email, by email (ADR 0032). The Inbox has no database, so it
// receives through `@poc/events`' database-less handler.
import {
  fgaReader,
  fgaReaderLink,
  fgaUserLister,
  type UserLister,
  unavailableUserLister,
} from "@poc/fga";
import { Resource } from "sst";

import { notificationsHandler } from "./notify.ts";

let users: UserLister | undefined;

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
  // ListUsers through the Inbox's own read-only client, `InboxFga` (ADR
  // 0072). Without it every Time off, Files and Entities Event fails, to be retried, rather
  // than telling nobody.
  users: () => {
    if (!users) {
      const link = fgaReaderLink(Resource, "InboxFga");
      users = link
        ? fgaUserLister({ client: fgaReader(link) })
        : unavailableUserLister();
    }
    return users;
  },
});
