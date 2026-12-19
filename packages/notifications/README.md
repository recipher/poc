# @poc/notifications

The browser's Novu client ([ADR 0020](../../docs/adr/0020-notifications-go-through-novu-cloud-in-the-eu.md)): a User's Notifications, read and marked in the browser, their Notification preferences, read and saved there too ([ADR 0032](../../docs/adr/0032-notification-preferences-live-in-novu-one-workflow-per-app.md)), and the hash a server makes to open them. Only the Shell (for the bell in its Shell header), the Inbox and Settings (for its Notifications tab) import it; Novu's server API stays in `@poc/inbox`, and no other App touches Novu. Its API is ours, not Novu's: its `Notification` type is ours, and it never says "archive" (Novu's word stays inside, as our **done**).

## Server: `@poc/notifications/server`

`subscriberId(email)` is Novu's subscriber id for a User, their email trimmed and lowercased ([ADR 0021](../../docs/adr/0021-novu-knows-a-user-by-their-lowercased-email.md)), as `InboxSubscriber` triggers to. `subscriberHash` signs it with the Novu environment's secret key to open the User's session in the browser; it never expires (see ADR 0020's consequences).

`notificationsSettingsFor(email)` is what a server hands the browser, from its `Novu` link, never the secret key. It's `undefined` without an email or on a stage without the link, which means no Notifications and an inert bell; it checks for the link first, since reading a missing one from `Resource` throws.

**A server makes these for the effective User**: the Impersonated User's email during an Impersonation ([ADR 0015](../../docs/adr/0015-impersonation-is-a-dev-only-record-keyed-by-sid.md)), which is what `@poc/auth`'s `getUser` gives.

## Browser: `@poc/notifications`

Plain React hooks, no router or framework ([ADR 0009](../../docs/adr/0009-the-shell-app-contract-has-a-framework-neutral-core.md)): `useNotifications(settings)` opens a `NotificationsClient` shared by every hook on the page with the same settings, and `useUnreadCount`, `useConnected` and `usePreferences` read from it. The client's calls are documented in `src/client.ts`; each rejects on failure.

- **A `Notification`'s `app` and `path`** are the record's App slug and its Location in that App, from the in-app step's `data` of the App's workflow (see [`@poc/inbox`](../inbox/README.md)). Check them as a `poc:navigate` request is before navigating; rows the Shell can't check get no link.
- **Unread brings a done one back** in Novu, so the Inbox offers `markUnread` only for those not done, and `list` ignores `unread` with `done`.
- **Novu marks one Notification a call**, so marking many makes as many calls at once and rejects if any fails.
- **Novu's list has no total**, so `list` counts with the same filter beside it.
- **`updatePreference` from `usePreferences` is optimistic**: it shows the change at once, then puts it back and rejects if saving fails, so the caller says so.

## Testing

`@poc/notifications/testing`'s `fakeNotifications` is an in-memory client with controls (see `src/testing.ts`). A test replaces the Novu-backed `openNotifications` with it, so the real hooks run over the fake:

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
- **Preferences go through the subscriber's session**, with the same HMAC as the Notifications, so the browser never holds the secret key. Novu lists a Channel for a workflow only if the workflow has a step for it, so a workflow without an email step has no `email` (read as off), and it never offers critical workflows as preferences. A trigger whose step a preference filtered out shows in Novu's activity feed as "Step filtered by subscriber workflow preferences", its job `canceled`: e2e's `settings.spec.ts` checks that.
