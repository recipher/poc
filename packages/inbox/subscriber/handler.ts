// `InboxSubscriber`'s Lambda handler: tells Owners about Changes to the
// Workers and Accounts they own, and an Administrator that the Holidays
// Sync they started finished, as Notifications in Novu (ADRs 0019 to
// 0021). The Inbox has no database, so it receives through `@poc/events`'
// database-less handler.
import { Resource } from "sst";

import { notificationsHandler } from "./notify.ts";

export const handler = notificationsHandler({ novu: () => Resource.Novu });
