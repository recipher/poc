# @poc/notifications

The one Novu client outside `InboxSubscriber` ([ADR 0020](../../docs/adr/0020-notifications-go-through-novu-cloud-in-the-eu.md)): a User's Notifications, read and marked in the browser, their Notification preferences, read and saved there too ([ADR 0032](../../docs/adr/0032-notification-preferences-live-in-novu-one-workflow-per-app.md)), and the hash a server makes to open them. Only the Shell (for the bell in its header), the Inbox and Settings (for its Notifications tab) import it; no other App imports Novu at all. Its API is ours, not Novu's: its `Notification` type is ours, and it never says "archive" (Novu's word stays inside, as our **done**).

## Server: `@poc/notifications/server`

- **`subscriberId(email)`**: Novu's subscriber id for a User, their email trimmed and lowercased ([ADR 0021](../../docs/adr/0021-novu-knows-a-user-by-their-lowercased-email.md)), as `InboxSubscriber` triggers to.
- **`subscriberHash(email, secretKey)`**: the HMAC-SHA256 (hex) of that id with the Novu environment's secret key, which opens the User's session in the browser. It never expires: see ADR 0020's consequences.
- **`notificationsSettings(email, novu)`**: what to hand the browser, `NotificationsSettings` (`subscriberId`, `subscriberHash`, `applicationIdentifier`, `apiUrl`, `socketUrl`; never the secret key), from the `Novu` link's properties. `undefined` without an email or without the link, which means no Notifications and an inert bell.

- **`notificationsSettingsFor(email)`**: `notificationsSettings` with this server's own `Novu` link, read from `Resource` only if it's there, since a stage without Novu has no link (and reading a missing one throws).

A server makes these for the **effective User**: the Impersonated User's email during an Impersonation (ADR 0015), which is what `@poc/auth`'s `getUser` gives. The Shell's root loader and the Inbox's layout each call `notificationsSettingsFor(user.email)`.

## Browser: `@poc/notifications`

Plain React hooks, no router or framework ([ADR 0009](../../docs/adr/0009-the-shell-app-contract-has-a-framework-neutral-core.md)):

- **`useNotifications(settings)`**: the User's `NotificationsClient`, opened from the settings the server gave, shared by every hook on the page that asks with the same settings, and closed once none does. `undefined` without settings, and on the server.
- **`useUnreadCount(client)`**: how many are unread, live: it asks once, then follows Novu's `unread_count_changed` (which Novu sends for marks made anywhere, every tab included). 0 without a client.
- **`useConnected(client)`**: whether the live connection is open.
- **`usePreferences(client, workflows)`**: the User's Notification preferences for each App in `workflows` (each App's workflow, by App slug: Settings passes `@poc/chrome/apps`' `notificationWorkflows`), as `preferences` (`{ [app]: { inApp, email } }`), `undefined` until they load and if they fail to (`error` says why). An App whose workflow Novu holds nothing for has `defaultPreferences` (In-app on, Email off). `updatePreference(app, channel, enabled)` shows the change at once, then saves it; if saving fails it puts it back and rejects, so the caller says so.

A `NotificationsClient` (each call rejects on failure):

- `unreadCount()`; `latest()`, the latest 10 (`latestCount`) not done, newest first, fresh each call (no cache);
- `list({ page, done?, app?, unread? })`, the Inbox's page `page` (from 1) of those not done, or with `done` of those done, from `app` alone (a slug) or every App, unread only or all (ignored with `done`: Novu refuses it, and done ones are read), newest first, `pageSize` (10) to a page, as `{ notifications, total }`: Novu's list has no total, so it counts with the same filter beside it;
- `unreadCounts(apps)`, how many are unread in all and from each of `apps`, as `{ total, apps: { [slug]: count } }`, in one call (Novu's `count` with many filters, at most 30);
- `markRead(ids)`, `markUnread(ids)`, `markDone(ids)` (out of the Inbox, and read) and `moveToInbox(ids)` (back, still read), each on one id or many (`Ids`). Novu marks one a call, so many are as many calls at once; it rejects if any fails. Novu's unread also brings a done one back, so the Inbox offers it only for those not done;
- `markAllRead(app?)`, every Notification or every one from `app`;
- `preferences()`, the User's Notification preferences by workflow id (`{ "worker-changed": { inApp, email } }`), fresh each call, leaving out critical workflows, which Novu never offers as preferences; `updatePreference(workflow, channel, enabled)`, a Channel (`inApp` or `email`) turned on or off for one workflow;
- `onUnreadCount(listener)`; `onReceived(listener)`, each new Notification as it arrives over the live connection (Novu's `notification_received`): the Shell's toasts and the Inbox's live list; `connected()`, `onConnected(listener)`, `close()`.

A `Notification` is `{ id, subject, body, app, path, read, done, createdAt }`. `app` and `path` are the record's App slug and its Location in that App, from the in-app step's `data` of the App's workflow (`worker-changed`, `account-changed`, `holidays-sync-finished`; see `@poc/inbox`'s README): check them as a `poc:navigate` request is before navigating. Rows the Shell can't check get no link.

## Testing

`@poc/notifications/testing`'s `fakeNotifications(notifications?, preferences?)` is an in-memory client (`fake.client`) with controls: `receive(notification)` adds one as Novu would (telling `onReceived`'s listeners, then announcing the new count), `connect()` / `disconnect()`, `calls.list` (each page and filter asked for) / `calls.unreadCounts` / `calls.markRead` / `calls.markUnread` / `calls.markDone` / `calls.moveToInbox` (each the ids, flattened) / `calls.markAllRead` / `calls.updatePreference` (each `{ workflow, channel, enabled }`), and `closed`. `preferences` holds the Notification preferences by workflow, as Novu would; `failures.preferences` / `failures.updatePreference` make those calls reject with the error set; `hold("preferences")` / `hold("updatePreference")` holds those calls until the function it returns is called, to see what shows while they load or save. `aNotification(overrides)` makes one. A test replaces the Novu-backed `openNotifications` with it, so the real hooks run over the fake:

```ts
vi.mock("@poc/notifications/novu", () => ({
  openNotifications: () => fake.client,
}));
```

See `packages/shell/app/root.test.tsx`. `npm test` needs no Novu; e2e (`notifications.spec.ts`) runs the real client against the local Novu.

## Things the code won't tell you

- **The live connection opens on the first `onUnreadCount`**, which `useUnreadCount` calls: `@novu/js` connects its socket on the first listener for a socket event, and the session (`POST /v1/inbox/session`) opens on the first call. `connected` follows `socket.connect.resolved` (an error means not connected) and `socket.disconnect.resolved`.
- **Locally `@novu/js` uses socket.io**; on Novu Cloud's own hosts PartySocket. The events are the same, but the Cloud transport is only exercised on `qa`.
- **`@novu/js` reads `localStorage` while opening its session**, so it works in the Shell's frames only because every package is same-site with the Shell (ADR 0020).
- **Novu's results don't throw**: each `@novu/js` call answers `{ data, error }`. The client turns an `error` into a rejection.
- **Preferences go through the subscriber's session**: `GET /v1/inbox/preferences` and `PATCH /v1/inbox/preferences/:workflowId`, with the same HMAC as the Notifications, so the browser never holds the secret key. Novu lists a Channel for a workflow only if the workflow has a step for it, so a workflow without an email step has no `email` (read as off). The local Docker Novu (3.21) supports them, and the server-side `/v2/subscribers/:id/preferences` too, and records a trigger whose step a preference filtered out in its activity feed (`GET /v1/notifications?subscriberIds=…`), as "Step filtered by subscriber workflow preferences", its job `canceled`: e2e's `settings.spec.ts` checks that.
